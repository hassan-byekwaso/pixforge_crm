import { randomUUID } from 'node:crypto';
import mongoose, { type ClientSession } from 'mongoose';
import { Job, type JobDocument, type JobType } from '../models/Job.js';

export const JOB_LEASE_MS = 5 * 60 * 1000;
export const JOB_HEARTBEAT_MS = 60 * 1000;
const MAX_RECOVERY_BATCH = 100;
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;

export interface QueueJob {
  id: string;
  type: JobType;
  dedupeKey: string;
  payload: Record<string, unknown>;
  status: 'Pending' | 'Running' | 'Completed' | 'Failed';
  runAt: Date;
  attempts: number;
  maxAttempts: number;
  lastError?: string;
  leaseToken?: string;
  leaseExpiresAt?: Date;
  lockedAt?: Date;
}

export interface JobFailure {
  status: 'Pending' | 'Failed';
  runAt: Date;
  lastError: string;
}

export interface JobQueueStore {
  claimNext(now: Date, leaseToken: string, leaseExpiresAt: Date): Promise<QueueJob | null>;
  findExpired(now: Date, legacyBefore: Date, limit: number): Promise<QueueJob[]>;
  recover(job: QueueJob, now: Date, legacyBefore: Date, failure: JobFailure): Promise<boolean>;
  renew(job: QueueJob, now: Date, leaseExpiresAt: Date): Promise<boolean>;
  fenceSideEffect(job: QueueJob, now: Date, signal: AbortSignal, effect: (session: ClientSession) => Promise<void>): Promise<void>;
  complete(job: QueueJob, now: Date): Promise<boolean>;
  fail(job: QueueJob, now: Date, failure: JobFailure): Promise<boolean>;
  countDue(now: Date): Promise<number>;
}

export interface JobHandlerContext {
  signal: AbortSignal;
  throwIfAborted(): void;
  runSideEffect(effect: (session: ClientSession) => Promise<void>): Promise<void>;
}

export type JobHandler = (job: QueueJob, context: JobHandlerContext) => Promise<void>;
export type JobHandlers = Partial<Record<JobType, JobHandler>>;

export interface JobQueueResult {
  processed: string[];
  failed: string[];
  recovered: number;
  remaining: number;
}

interface JobQueueOptions {
  clock?: () => Date;
  leaseMs?: number;
  heartbeatMs?: number;
  maxExecutionMs?: number;
  tokenFactory?: () => string;
}

export class UnsupportedJobTypeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedJobTypeError';
  }
}

export class JobLeaseLostError extends Error {
  constructor() {
    super('Job lease was lost before completion');
    this.name = 'JobLeaseLostError';
  }
}

export class JobExecutionTimeoutError extends Error {
  constructor() {
    super('Job exceeded its maximum execution duration');
    this.name = 'JobExecutionTimeoutError';
  }
}

function abortReason(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new JobLeaseLostError();
}

export function retryDelayMs(attempts: number): number {
  const exponent = Math.max(0, Math.min(20, attempts - 1));
  return Math.min(MAX_RETRY_DELAY_MS, 30 * 1000 * (2 ** exponent));
}

export function sanitizeJobError(error: unknown): string {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown job failure';
  return message
    .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted MongoDB URI]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\b(password|token|secret|authorization|api[_-]?key)\b\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, '$1=[redacted]')
    .slice(0, 1000);
}

export function createMongoJobQueueStore(): JobQueueStore {
  const toQueueJob = (job: JobDocument): QueueJob => ({
    id: job._id.toString(),
    type: job.type,
    dedupeKey: job.dedupeKey,
    payload: job.payload,
    status: job.status,
    runAt: job.runAt,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
    lastError: job.lastError,
    leaseToken: job.leaseToken,
    leaseExpiresAt: job.leaseExpiresAt,
    lockedAt: job.lockedAt,
  });

  const ownerFilter = (job: QueueJob, now: Date) => ({
    _id: job.id,
    status: 'Running' as const,
    leaseToken: job.leaseToken,
    leaseExpiresAt: { $gt: now },
  });

  return {
    async claimNext(now, leaseToken, leaseExpiresAt) {
      const job = await Job.findOneAndUpdate(
        { status: 'Pending', runAt: { $lte: now }, $expr: { $lt: ['$attempts', '$maxAttempts'] } },
        { $set: { status: 'Running', leaseToken, leaseExpiresAt }, $inc: { attempts: 1 } },
        { sort: { runAt: 1, _id: 1 }, returnDocument: 'after' },
      ).select('+leaseToken').exec();
      return job ? toQueueJob(job) : null;
    },
    async findExpired(now, legacyBefore, limit) {
      const jobs = await Job.find({
        status: 'Running',
        $or: [
          { leaseExpiresAt: { $lte: now } },
          { leaseExpiresAt: { $exists: false }, lockedAt: { $lte: legacyBefore } },
          { leaseExpiresAt: { $exists: false }, lockedAt: { $exists: false } },
        ],
      }).select('+leaseToken').sort({ leaseExpiresAt: 1, lockedAt: 1, _id: 1 }).limit(limit).exec();
      return jobs.map(toQueueJob);
    },
    async recover(job, now, legacyBefore, failure) {
      const leaseCondition = job.leaseExpiresAt
        ? { leaseExpiresAt: { $lte: now } }
        : {
          leaseExpiresAt: { $exists: false },
          lockedAt: job.lockedAt ? { $lte: legacyBefore } : { $exists: false },
        };
      const result = await Job.updateOne(
        { _id: job.id, status: 'Running', leaseToken: job.leaseToken, ...leaseCondition },
        {
          $set: { status: failure.status, runAt: failure.runAt, lastError: failure.lastError },
          $unset: { leaseToken: 1, leaseExpiresAt: 1, lockedAt: 1 },
        },
      ).exec();
      return result.modifiedCount === 1;
    },
    async renew(job, now, leaseExpiresAt) {
      const result = await Job.updateOne(
        ownerFilter(job, now),
        { $set: { leaseExpiresAt } },
      ).exec();
      return result.modifiedCount === 1;
    },
    async fenceSideEffect(job, _now, signal, effect) {
      if (signal.aborted) throw abortReason(signal);
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          if (signal.aborted) throw abortReason(signal);
          const result = await Job.updateOne(
            ownerFilter(job, new Date()),
            { $inc: { fenceVersion: 1 } },
            { session },
          ).exec();
          if (result.modifiedCount !== 1) throw new JobLeaseLostError();
          await effect(session);
          if (signal.aborted) throw abortReason(signal);
        });
      } finally {
        await session.endSession();
      }
    },
    async complete(job, now) {
      const result = await Job.updateOne(
        ownerFilter(job, now),
        { $set: { status: 'Completed' }, $unset: { leaseToken: 1, leaseExpiresAt: 1, lockedAt: 1, lastError: 1 } },
      ).exec();
      return result.modifiedCount === 1;
    },
    async fail(job, now, failure) {
      const result = await Job.updateOne(
        ownerFilter(job, now),
        {
          $set: { status: failure.status, runAt: failure.runAt, lastError: failure.lastError },
          $unset: { leaseToken: 1, leaseExpiresAt: 1, lockedAt: 1 },
        },
      ).exec();
      return result.modifiedCount === 1;
    },
    countDue: (now) => Job.countDocuments({ status: 'Pending', runAt: { $lte: now } }).exec(),
  };
}

export function createJobQueue(
  store: JobQueueStore,
  handlers: JobHandlers,
  options: JobQueueOptions = {},
) {
  const clock = options.clock ?? (() => new Date());
  const leaseMs = options.leaseMs ?? JOB_LEASE_MS;
  const heartbeatMs = options.heartbeatMs ?? JOB_HEARTBEAT_MS;
  const maxExecutionMs = options.maxExecutionMs ?? 15 * 60 * 1000;
  const tokenFactory = options.tokenFactory ?? randomUUID;

  async function recoverExpiredJobs(now: Date): Promise<number> {
    const legacyBefore = new Date(now.getTime() - leaseMs);
    const expiredJobs = await store.findExpired(now, legacyBefore, MAX_RECOVERY_BATCH);
    let recovered = 0;

    for (const job of expiredJobs) {
      const exhausted = job.attempts >= job.maxAttempts;
      const failure: JobFailure = {
        status: exhausted ? 'Failed' : 'Pending',
        runAt: exhausted ? now : new Date(now.getTime() + retryDelayMs(job.attempts)),
        lastError: exhausted
          ? 'Worker lease expired after the retry limit was reached'
          : 'Worker lease expired before job completion',
      };
      if (await store.recover(job, now, legacyBefore, failure)) recovered += 1;
    }

    return recovered;
  }

  async function processLeasedJob(job: QueueJob, handler: JobHandler): Promise<void> {
    const controller = new AbortController();
    const deadlineAt = clock().getTime() + maxExecutionMs;
    let stopped = false;
    let renewalInFlight = false;
    let renewalTimer: ReturnType<typeof setTimeout> | undefined;

    const abort = (reason: Error): void => {
      if (!controller.signal.aborted) controller.abort(reason);
    };

    const scheduleRenewal = (): void => {
      if (stopped || controller.signal.aborted) return;
      const remaining = deadlineAt - clock().getTime();
      if (remaining <= 0) {
        abort(new JobExecutionTimeoutError());
        return;
      }
      renewalTimer = setTimeout(() => void renew(), Math.min(heartbeatMs, remaining));
    };

    const renew = async (): Promise<void> => {
      if (stopped || renewalInFlight || controller.signal.aborted) return;
      if (clock().getTime() >= deadlineAt) {
        abort(new JobExecutionTimeoutError());
        return;
      }
      renewalInFlight = true;
      try {
        const now = clock();
        const renewed = await store.renew(job, now, new Date(now.getTime() + leaseMs));
        if (!renewed) abort(new JobLeaseLostError());
      } catch {
        abort(new JobLeaseLostError());
      } finally {
        renewalInFlight = false;
      }
      scheduleRenewal();
    };

    const context: JobHandlerContext = {
      signal: controller.signal,
      throwIfAborted: () => {
        if (controller.signal.aborted) throw abortReason(controller.signal);
      },
      runSideEffect: async (effect) => {
        if (controller.signal.aborted) throw abortReason(controller.signal);
        await store.fenceSideEffect(job, clock(), controller.signal, effect);
        if (controller.signal.aborted) throw abortReason(controller.signal);
      },
    };
    let rejectOnAbort!: (error: Error) => void;
    const abortPromise = new Promise<never>((_resolve, reject) => { rejectOnAbort = reject; });
    const onAbort = (): void => rejectOnAbort(abortReason(controller.signal));
    controller.signal.addEventListener('abort', onAbort, { once: true });
    const deadlineTimer = setTimeout(() => abort(new JobExecutionTimeoutError()), maxExecutionMs);
    scheduleRenewal();
    try {
      const handlerPromise = Promise.resolve().then(() => handler(job, context));
      handlerPromise.catch(() => undefined);
      await Promise.race([handlerPromise, abortPromise]);
      if (controller.signal.aborted) throw abortReason(controller.signal);
    } finally {
      stopped = true;
      controller.signal.removeEventListener('abort', onAbort);
      if (renewalTimer) clearTimeout(renewalTimer);
      if (deadlineTimer) clearTimeout(deadlineTimer);
    }
  }

  async function processDue(limit: number): Promise<JobQueueResult> {
    const recovered = await recoverExpiredJobs(clock());
    const processed: string[] = [];
    const failed: string[] = [];

    for (let index = 0; index < limit; index += 1) {
      const now = clock();
      const job = await store.claimNext(now, tokenFactory(), new Date(now.getTime() + leaseMs));
      if (!job) break;

      const handler = job.type === 'integration-retry' ? undefined : handlers[job.type];
      if (!handler) {
        const reason = job.type === 'integration-retry'
          ? 'Integration retry is unsupported: no provider adapter is implemented'
          : `Unsupported job type: ${job.type}`;
        const failure = { status: 'Failed' as const, runAt: now, lastError: reason };
        if (await store.fail(job, now, failure)) failed.push(job.id);
        continue;
      }

      try {
        await processLeasedJob(job, handler);
        if (await store.complete(job, clock())) processed.push(job.id);
      } catch (error) {
        if (error instanceof JobLeaseLostError) continue;
        const failureNow = clock();
        const permanent = error instanceof UnsupportedJobTypeError;
        const exhausted = job.attempts >= job.maxAttempts;
        const failure: JobFailure = {
          status: permanent || exhausted ? 'Failed' : 'Pending',
          runAt: permanent || exhausted
            ? failureNow
            : new Date(failureNow.getTime() + retryDelayMs(job.attempts)),
          lastError: sanitizeJobError(error),
        };
        if (await store.fail(job, failureNow, failure)) failed.push(job.id);
      }
    }

    return { processed, failed, recovered, remaining: await store.countDue(clock()) };
  }

  return { processDue, recoverExpiredJobs };
}