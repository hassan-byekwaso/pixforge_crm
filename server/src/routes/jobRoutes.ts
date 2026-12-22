import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { env } from '../config/env.js';
import { Job, JOB_TYPES } from '../models/Job.js';
import { Notification } from '../models/Notification.js';
import { FollowUp } from '../models/FollowUp.js';
import { Task } from '../models/Task.js';
import { createJobQueue, createMongoJobQueueStore, type JobHandlerContext, type QueueJob } from '../services/jobQueue.js';
import { pendingJobFilter, schedulePendingJob } from '../services/jobScheduling.js';

const scheduleSchema = z.object({
	type: z.enum(JOB_TYPES),
	dedupeKey: z.string().trim().min(1).max(160),
	runAt: z.coerce.date(),
	payload: z.record(z.string(), z.unknown()).optional(),
	maxAttempts: z.number().int().min(1).max(20).optional(),
});

export const jobRoutes = Router();
jobRoutes.use(requireAuth);

jobRoutes.post('/schedule', async (req, res) => {
	const input = scheduleSchema.parse(req.body);
	const job = await schedulePendingJob(() => Job.findOneAndUpdate(
			pendingJobFilter(input.dedupeKey),
			{
				$set: {
					type: input.type,
					payload: input.payload || {},
					runAt: input.runAt,
					status: 'Pending',
					maxAttempts: input.maxAttempts || 5,
				},
			},
			{ upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, runValidators: true },
		));
	res.status(201).json({ success: true, data: job });
});

jobRoutes.get('/', async (_req, res) => {
	const jobs = await Job.find().sort({ runAt: 1 }).limit(100);
	res.json({ success: true, data: jobs });
});

async function createNotification(job: QueueJob, context: JobHandlerContext): Promise<void> {
	context.throwIfAborted();
	const recipient = typeof job.payload.recipient === 'string' ? job.payload.recipient : '';
	if (!recipient) return;
	await context.runSideEffect(async (session) => {
		await Notification.findOneAndUpdate(
			{ recipient, dedupeKey: job.dedupeKey },
			{
				recipient,
				type: job.type,
				title: typeof job.payload.title === 'string' ? job.payload.title : 'Reminder',
				message: typeof job.payload.message === 'string' ? job.payload.message : 'A scheduled reminder is due.',
				dedupeKey: job.dedupeKey,
				metadata: job.payload,
			},
			{ upsert: true, setDefaultsOnInsert: true, session },
		);
	});
}

const queue = createJobQueue(createMongoJobQueueStore(), {
	notification: createNotification,
	'overdue-notification': createNotification,
	'follow-up-reminder': async (job, context) => {
		await createNotification(job, context);
		context.throwIfAborted();
		const followUpId = job.payload.followUpId;
		if (typeof followUpId === 'string') {
			await context.runSideEffect(async (session) => {
				await FollowUp.updateOne(
					{ _id: followUpId, status: 'Pending' },
					{ $set: { updatedAt: new Date() } },
					{ session },
				);
			});
		}
	},
	'task-reminder': async (job, context) => {
		await createNotification(job, context);
		context.throwIfAborted();
		const taskId = job.payload.taskId;
		if (typeof taskId === 'string') {
			await context.runSideEffect(async (session) => {
				await Task.updateOne(
					{ _id: taskId, status: { $nin: ['Completed', 'Cancelled'] } },
					{ $set: { updatedAt: new Date() } },
					{ session },
				);
			});
		}
	},
}, { maxExecutionMs: env.JOB_MAX_EXECUTION_MS });

jobRoutes.post('/process', async (req, res) => {
	const requestedLimit = Number(req.query.limit ?? 10);
	const limit = Number.isFinite(requestedLimit)
		? Math.min(100, Math.max(1, Math.trunc(requestedLimit)))
		: 10;
	const result = await queue.processDue(limit);
	res.json({ success: true, data: result });
});
