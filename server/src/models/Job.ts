import mongoose, { Document, Schema } from 'mongoose';

export const JOB_TYPES = ['follow-up-reminder', 'overdue-notification', 'task-reminder', 'integration-retry', 'notification'] as const;
export type JobType = typeof JOB_TYPES[number];

export interface JobDocument extends Document {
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
	fenceVersion: number;
	lockedAt?: Date;
}

const job = new Schema<JobDocument>({
	type: { type: String, enum: JOB_TYPES, required: true },
	dedupeKey: { type: String, required: true, maxlength: 160 },
	payload: { type: Schema.Types.Mixed, default: {} },
	status: { type: String, enum: ['Pending', 'Running', 'Completed', 'Failed'], default: 'Pending', required: true },
	runAt: { type: Date, required: true },
	attempts: { type: Number, min: 0, default: 0 },
	maxAttempts: { type: Number, min: 1, max: 20, default: 5 },
	lastError: { type: String, maxlength: 1000 },
	leaseToken: { type: String, select: false },
	leaseExpiresAt: Date,
	fenceVersion: { type: Number, min: 0, default: 0 },
	lockedAt: Date,
}, { timestamps: true });

job.index({ dedupeKey: 1 }, { unique: true });
job.index({ status: 1, runAt: 1 });
job.index({ status: 1, leaseExpiresAt: 1 });

export const Job = mongoose.model<JobDocument>('Job', job);
