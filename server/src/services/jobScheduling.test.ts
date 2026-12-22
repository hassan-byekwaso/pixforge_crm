import { describe, expect, it } from 'vitest';
import { pendingJobFilter, schedulePendingJob } from './jobScheduling.js';

describe('job schedule deduplication', () => {
  it('only updates a matching pending job', () => {
    expect(pendingJobFilter('daily-reminder')).toEqual({ dedupeKey: 'daily-reminder', status: 'Pending' });
  });

  it('returns a conflict instead of replacing a claimed or finalized dedupe key', async () => {
    const duplicateKeyError = Object.assign(new Error('duplicate key'), { code: 11000 });
    await expect(schedulePendingJob(async () => { throw duplicateKeyError; })).rejects.toMatchObject({
      statusCode: 409,
      code: 'JOB_ALREADY_FINALIZED',
    });
  });

  it('preserves non-duplicate persistence errors', async () => {
    const databaseError = new Error('database unavailable');
    await expect(schedulePendingJob(async () => { throw databaseError; })).rejects.toBe(databaseError);
  });
});