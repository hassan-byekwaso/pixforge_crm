import { AppError } from '../utils/errors.js';

export function pendingJobFilter(dedupeKey: string) {
  return { dedupeKey, status: 'Pending' as const };
}

export async function schedulePendingJob<T>(upsert: () => Promise<T>): Promise<T> {
  try {
    return await upsert();
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
      throw new AppError(409, 'This job key is already claimed or finalized', 'JOB_ALREADY_FINALIZED');
    }
    throw error;
  }
}