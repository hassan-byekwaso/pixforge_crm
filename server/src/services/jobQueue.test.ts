import { beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose, { type ClientSession } from 'mongoose';
import {
  createJobQueue,
  createMongoJobQueueStore,
  JobLeaseLostError,
  sanitizeJobError,
  type JobFailure,
  type JobQueueStore,
  type QueueJob,
} from './jobQueue.js';
import { Job } from '../models/Job.js';

const fixedTime = new Date('2026-12-22T10:00:00.000Z');

function makeJob(overrides: Partial<QueueJob> = {}): QueueJob {
  return {
    id: 'job-1',
    type: 'notification',
    dedupeKey: 'dedupe-1',
    payload: {},
    status: 'Pending',
    runAt: new Date(fixedTime),
    attempts: 0,
    maxAttempts: 3,
    ...overrides,
  };
}

class MemoryJobStore implements JobQueueStore {
  readonly jobs: QueueJob[] = [];
  renewShouldFail = false;
  renewCalls = 0;

  async claimNext(now: Date, leaseToken: string, leaseExpiresAt: Date): Promise<QueueJob | null> {
    const job = this.jobs
      .filter((item) => item.status === 'Pending' && item.runAt <= now && item.attempts < item.maxAttempts)
      .sort((left, right) => left.runAt.getTime() - right.runAt.getTime())[0];
    if (!job) return null;
    job.status = 'Running';
    job.attempts += 1;
    job.leaseToken = leaseToken;
    job.leaseExpiresAt = new Date(leaseExpiresAt);
    return { ...job };
  }

  async findExpired(now: Date, legacyBefore: Date, limit: number): Promise<QueueJob[]> {
    return this.jobs
      .filter((job) => job.status === 'Running' && (
        (job.leaseExpiresAt !== undefined && job.leaseExpiresAt <= now)
        || (job.leaseExpiresAt === undefined && job.lockedAt !== undefined && job.lockedAt <= legacyBefore)
        || (job.leaseExpiresAt === undefined && job.lockedAt === undefined)
      ))
      .slice(0, limit)
      .map((job) => ({ ...job }));
  }

  async recover(job: QueueJob, now: Date, legacyBefore: Date, failure: JobFailure): Promise<boolean> {
    const current = this.jobs.find((item) => item.id === job.id);
    if (!current || current.status !== 'Running' || current.leaseToken !== job.leaseToken) return false;
    const expired = current.leaseExpiresAt !== undefined
      ? current.leaseExpiresAt <= now
      : current.lockedAt === undefined || current.lockedAt <= legacyBefore;
    if (!expired) return false;
    current.status = failure.status;
    current.runAt = failure.runAt;
    current.lastError = failure.lastError;
    current.leaseToken = undefined;
    current.leaseExpiresAt = undefined;
    current.lockedAt = undefined;
    return true;
  }

  async renew(job: QueueJob, now: Date, leaseExpiresAt: Date): Promise<boolean> {
    this.renewCalls += 1;
    const current = this.jobs.find((item) => item.id === job.id);
    if (!current || current.status !== 'Running' || current.leaseToken !== job.leaseToken) return false;
    if (this.renewShouldFail) {
      current.leaseExpiresAt = new Date(now.getTime() - 1);
      return false;
    }
    if (!current.leaseExpiresAt || current.leaseExpiresAt <= now) return false;
    current.leaseExpiresAt = leaseExpiresAt;
    return true;
  }

  async fenceSideEffect(job: QueueJob, now: Date, signal: AbortSignal, effect: (session: ClientSession) => Promise<void>): Promise<void> {
    if (signal.aborted) throw signal.reason;
    const current = this.jobs.find((item) => item.id === job.id);
    if (!current || current.status !== 'Running' || current.leaseToken !== job.leaseToken || !current.leaseExpiresAt || current.leaseExpiresAt <= now) {
      throw new JobLeaseLostError();
    }
    await effect({} as ClientSession);
    if (signal.aborted) throw signal.reason;
  }

  async complete(job: QueueJob, now: Date): Promise<boolean> {
    const current = this.jobs.find((item) => item.id === job.id);
    if (!current || current.status !== 'Running' || current.leaseToken !== job.leaseToken) return false;
    if (!current.leaseExpiresAt || current.leaseExpiresAt <= now) return false;
    current.status = 'Completed';
    current.leaseToken = undefined;
    current.leaseExpiresAt = undefined;
    current.lockedAt = undefined;
    current.lastError = undefined;
    return true;
  }

  async fail(job: QueueJob, now: Date, failure: JobFailure): Promise<boolean> {
    const current = this.jobs.find((item) => item.id === job.id);
    if (!current || current.status !== 'Running' || current.leaseToken !== job.leaseToken) return false;
    if (!current.leaseExpiresAt || current.leaseExpiresAt <= now) return false;
    current.status = failure.status;
    current.runAt = failure.runAt;
    current.lastError = failure.lastError;
    current.leaseToken = undefined;
    current.leaseExpiresAt = undefined;
    current.lockedAt = undefined;
    return true;
  }

  async countDue(now: Date): Promise<number> {
    return this.jobs.filter((job) => job.status === 'Pending' && job.runAt <= now).length;
  }
}

describe('persistent job queue policy', () => {
  let store: MemoryJobStore;
  let now: Date;

  beforeEach(() => {
    store = new MemoryJobStore();
    now = new Date(fixedTime);
  });

  it('allows only one of two concurrent workers to claim a job', async () => {
    store.jobs.push(makeJob());
    let releaseHandler!: () => void;
    let handlerStarted!: () => void;
    const handlerGate = new Promise<void>((resolve) => { releaseHandler = resolve; });
    const started = new Promise<void>((resolve) => { handlerStarted = resolve; });
    let calls = 0;
    const handlers = { notification: async () => { calls += 1; handlerStarted(); await handlerGate; } };
    const options = { clock: () => new Date(now), tokenFactory: (() => { let value = 0; return () => `worker-${++value}`; })() };
    const firstWorker = createJobQueue(store, handlers, options);
    const secondWorker = createJobQueue(store, handlers, options);

    const firstRun = firstWorker.processDue(1);
    await started;
    const secondRun = await secondWorker.processDue(1);
    releaseHandler();
    const firstResult = await firstRun;

    expect(calls).toBe(1);
    expect(firstResult.processed).toEqual(['job-1']);
    expect(secondRun.processed).toEqual([]);
    expect(store.jobs[0].attempts).toBe(1);
  });

  it('claims a job only once and does not reclaim it after completion', async () => {
    store.jobs.push(makeJob());
    const queue = createJobQueue(store, { notification: async () => undefined }, { clock: () => new Date(now) });

    const first = await queue.processDue(1);
    const second = await queue.processDue(1);

    expect(first.processed).toEqual(['job-1']);
    expect(second.processed).toEqual([]);
    expect(store.jobs[0]).toMatchObject({ status: 'Completed', attempts: 1 });
  });

  it('recovers an expired running job and schedules its next attempt', async () => {
    store.jobs.push(makeJob({
      status: 'Running', attempts: 1, leaseToken: 'stale-worker',
      leaseExpiresAt: new Date(now.getTime() - 1),
    }));
    const queue = createJobQueue(store, {}, { clock: () => new Date(now) });

    const result = await queue.processDue(1);

    expect(result.recovered).toBe(1);
    expect(store.jobs[0].status).toBe('Pending');
    expect(store.jobs[0].runAt.getTime()).toBe(now.getTime() + 30_000);
    expect(store.jobs[0].lastError).toContain('lease expired');
  });

  it('does not recover a job whose active lease has not expired', async () => {
    store.jobs.push(makeJob({
      status: 'Running', attempts: 1, leaseToken: 'active-worker',
      leaseExpiresAt: new Date(now.getTime() + 30_000),
    }));
    const queue = createJobQueue(store, {}, { clock: () => new Date(now) });

    const result = await queue.processDue(1);

    expect(result.recovered).toBe(0);
    expect(store.jobs[0]).toMatchObject({ status: 'Running', leaseToken: 'active-worker' });
  });

  it('uses one atomic MongoDB find-and-update operation to claim work', async () => {
    const nowAtClaim = new Date(now);
    const atomicClaim = vi.spyOn(Job, 'findOneAndUpdate').mockReturnValue({
      select: () => ({ exec: async () => null }),
    } as never);
    try {
      await createMongoJobQueueStore().claimNext(nowAtClaim, 'claim-token', new Date(nowAtClaim.getTime() + 300_000));
      expect(atomicClaim).toHaveBeenCalledOnce();
      expect(atomicClaim).toHaveBeenCalledWith(
        { status: 'Pending', runAt: { $lte: nowAtClaim }, $expr: { $lt: ['$attempts', '$maxAttempts'] } },
        { $set: { status: 'Running', leaseToken: 'claim-token', leaseExpiresAt: new Date(nowAtClaim.getTime() + 300_000) }, $inc: { attempts: 1 } },
        { sort: { runAt: 1, _id: 1 }, returnDocument: 'after' },
      );
    } finally {
      atomicClaim.mockRestore();
    }
  });

  it('requires the current unexpired token for renewal, completion, and failure', async () => {
    const nowAtUpdate = new Date(now);
    const job = makeJob({
      status: 'Running', leaseToken: 'current-owner',
      leaseExpiresAt: new Date(nowAtUpdate.getTime() + 10_000),
    });
    const update = vi.spyOn(Job, 'updateOne').mockReturnValue({
      exec: async () => ({ modifiedCount: 1 }),
    } as never);
    const storeAdapter = createMongoJobQueueStore();
    const ownerFilter = {
      _id: job.id,
      status: 'Running',
      leaseToken: 'current-owner',
      leaseExpiresAt: { $gt: nowAtUpdate },
    };
    try {
      await storeAdapter.renew(job, nowAtUpdate, new Date(nowAtUpdate.getTime() + 20_000));
      await storeAdapter.complete(job, nowAtUpdate);
      await storeAdapter.fail(job, nowAtUpdate, { status: 'Failed', runAt: nowAtUpdate, lastError: 'failure' });

      expect(update).toHaveBeenNthCalledWith(1, ownerFilter, { $set: { leaseExpiresAt: new Date(nowAtUpdate.getTime() + 20_000) } });
      expect(update).toHaveBeenNthCalledWith(2, ownerFilter, {
        $set: { status: 'Completed' },
        $unset: { leaseToken: 1, leaseExpiresAt: 1, lockedAt: 1, lastError: 1 },
      });
      expect(update).toHaveBeenNthCalledWith(3, ownerFilter, {
        $set: { status: 'Failed', runAt: nowAtUpdate, lastError: 'failure' },
        $unset: { leaseToken: 1, leaseExpiresAt: 1, lockedAt: 1 },
      });
    } finally {
      update.mockRestore();
    }
  });

  it('does not perform a fenced Mongo side effect when the owner token is stale', async () => {
    const nowAtFence = new Date(now);
    const job = makeJob({ status: 'Running', leaseToken: 'stale-owner' });
    const session = {
      withTransaction: async (callback: () => Promise<unknown>) => callback(),
      endSession: async () => undefined,
    } as unknown as ClientSession;
    const startSession = vi.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    const update = vi.spyOn(Job, 'updateOne').mockReturnValue({
      exec: async () => ({ modifiedCount: 0 }),
    } as never);
    const effect = vi.fn(async () => undefined);
    try {
      await expect(createMongoJobQueueStore().fenceSideEffect(job, nowAtFence, new AbortController().signal, effect))
        .rejects.toBeInstanceOf(JobLeaseLostError);
      expect(update).toHaveBeenCalledWith(
        {
          _id: job.id,
          status: 'Running',
          leaseToken: 'stale-owner',
          leaseExpiresAt: { $gt: expect.any(Date) },
        },
        { $inc: { fenceVersion: 1 } },
        { session },
      );
      expect(effect).not.toHaveBeenCalled();
    } finally {
      update.mockRestore();
      startSession.mockRestore();
    }
  });

  it('recovers an expired lease at most once across concurrent workers', async () => {
    store.jobs.push(makeJob({
      status: 'Running', attempts: 1, leaseToken: 'stale-worker',
      leaseExpiresAt: new Date(now.getTime() - 1),
    }));
    const firstWorker = createJobQueue(store, {}, { clock: () => new Date(now) });
    const secondWorker = createJobQueue(store, {}, { clock: () => new Date(now) });

    const recoveryCounts = await Promise.all([
      firstWorker.recoverExpiredJobs(new Date(now)),
      secondWorker.recoverExpiredJobs(new Date(now)),
    ]);

    expect(recoveryCounts.reduce((total, count) => total + count, 0)).toBe(1);
    expect(store.jobs[0].status).toBe('Pending');
  });

  it('aborts a running handler on lease loss and fences its side effect after reclaim', async () => {
    store.jobs.push(makeJob({ maxAttempts: 4 }));
    store.renewShouldFail = true;
    let releaseStaleHandler!: () => void;
    let resolveStarted!: () => void;
    let resolveStaleAttempt!: () => void;
    let staleSignal: AbortSignal | undefined;
    let sideEffects = 0;
    const staleGate = new Promise<void>((resolve) => { releaseStaleHandler = resolve; });
    const started = new Promise<void>((resolve) => { resolveStarted = resolve; });
    const staleAttempt = new Promise<void>((resolve) => { resolveStaleAttempt = resolve; });
    const firstWorker = createJobQueue(store, {
      notification: async (_job, context) => {
        staleSignal = context.signal;
        resolveStarted();
        await staleGate;
        try {
          await context.runSideEffect(async () => { sideEffects += 1; });
        } catch {
          resolveStaleAttempt();
        }
      },
    }, { clock: () => new Date(now), leaseMs: 1000, heartbeatMs: 5, maxExecutionMs: 10_000 });

    const firstRun = firstWorker.processDue(1);
    await started;
    await firstRun;
    expect(staleSignal?.aborted).toBe(true);

    store.renewShouldFail = false;
    now = new Date(now.getTime() + 1000);
    const replacementWorker = createJobQueue(store, {
      notification: async (_job, context) => context.runSideEffect(async () => { sideEffects += 1; }),
    }, { clock: () => new Date(now) });
    await replacementWorker.recoverExpiredJobs(new Date(now));
    now = new Date(store.jobs[0].runAt.getTime() + 1);
    await replacementWorker.processDue(1);

    releaseStaleHandler();
    await staleAttempt;
    expect(sideEffects).toBe(1);
    expect(store.jobs[0].status).toBe('Completed');
  });

  it('times out a non-settling handler and applies the ordinary retry policy', async () => {
    store.jobs.push(makeJob({ maxAttempts: 2 }));
    let timeoutSignal: AbortSignal | undefined;
    const queue = createJobQueue(store, {
      notification: async (_job, context) => {
        timeoutSignal = context.signal;
        return new Promise<void>(() => undefined);
      },
    }, { clock: () => new Date(now), leaseMs: 5000, heartbeatMs: 5, maxExecutionMs: 40 });

    await queue.processDue(1);
    const renewalsAtTimeout = store.renewCalls;
    await new Promise((resolve) => setTimeout(resolve, 15));

    expect(store.jobs[0]).toMatchObject({ status: 'Pending', attempts: 1 });
    expect(store.jobs[0].lastError).toContain('maximum execution duration');
    expect(timeoutSignal?.aborted).toBe(true);
    expect(store.renewCalls).toBe(renewalsAtTimeout);
  });

  it('recovers an expired timed-out lease after failure cannot update its owner state', async () => {
    store.jobs.push(makeJob({ maxAttempts: 2 }));
    let fakeNow = new Date(fixedTime);
    const queue = createJobQueue(store, {
      notification: async () => {
        setTimeout(() => { fakeNow = new Date(fixedTime.getTime() + 11); }, 20);
        return new Promise<void>(() => undefined);
      },
    }, { clock: () => new Date(fakeNow), leaseMs: 10, heartbeatMs: 1000, maxExecutionMs: 40 });

    await queue.processDue(1);
    expect(store.jobs[0].status).toBe('Running');
    const recovered = await queue.recoverExpiredJobs(new Date(fakeNow));

    expect(recovered).toBe(1);
    expect(store.jobs[0]).toMatchObject({ status: 'Pending', attempts: 1 });
  });

  it('marks a crashed final attempt failed during lease recovery', async () => {
    store.jobs.push(makeJob({
      status: 'Running', attempts: 3, maxAttempts: 3, leaseToken: 'crashed-final-worker',
      leaseExpiresAt: new Date(now.getTime() - 1),
    }));
    const queue = createJobQueue(store, {}, { clock: () => new Date(now) });

    const recovered = await queue.recoverExpiredJobs(new Date(now));

    expect(recovered).toBe(1);
    expect(store.jobs[0]).toMatchObject({ status: 'Failed', attempts: 3 });
  });

  it('respects retry limits and marks the final failed attempt', async () => {
    store.jobs.push(makeJob({ maxAttempts: 2 }));
    const queue = createJobQueue(store, { notification: async () => { throw new Error('temporary database failure'); } }, { clock: () => new Date(now) });

    await queue.processDue(1);
    expect(store.jobs[0]).toMatchObject({ status: 'Pending', attempts: 1 });
    now = new Date(store.jobs[0].runAt.getTime() + 1);
    await queue.processDue(1);

    expect(store.jobs[0]).toMatchObject({ status: 'Failed', attempts: 2 });
    expect(store.jobs[0].lastError).toContain('temporary database failure');
    expect(await queue.processDue(1)).toMatchObject({ processed: [], failed: [] });
  });

  it('permanently fails integration retries when no provider adapter exists', async () => {
    store.jobs.push(makeJob({ type: 'integration-retry' }));
    const queue = createJobQueue(store, {}, { clock: () => new Date(now) });

    const result = await queue.processDue(1);

    expect(result.failed).toEqual(['job-1']);
    expect(store.jobs[0]).toMatchObject({ status: 'Failed', attempts: 1 });
    expect(store.jobs[0].lastError).toContain('no provider adapter is implemented');
  });

  it('does not declare a TTL index that can delete leased jobs', () => {
    const ttlIndexes = Job.schema.indexes().filter(([, options]) => options?.expireAfterSeconds !== undefined);
    expect(ttlIndexes).toEqual([]);
  });

  it('redacts connection strings and credential-like values from failure details', () => {
    const message = sanitizeJobError(new Error(
      'failed mongodb+srv://user:password@cluster.example/db Bearer bearer-secret password=top-secret token:token-secret',
    ));

    expect(message).not.toContain('cluster.example');
    expect(message).not.toContain('bearer-secret');
    expect(message).not.toContain('top-secret');
    expect(message).not.toContain('token-secret');
    expect(message).toContain('[redacted MongoDB URI]');
  });
});