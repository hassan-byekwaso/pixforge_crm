import { z } from 'zod';
import { FOLLOW_UP_STATUSES, FOLLOW_UP_TARGET_TYPES } from '../models/FollowUp.js';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID');
const emptyQueryValue = (value: unknown) => typeof value === 'string' && value.trim() === '' ? undefined : value;

const dueAtSchema = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.coerce.date(),
);

export const createFollowUpSchema = z.object({
  targetType: z.enum(FOLLOW_UP_TARGET_TYPES),
  targetId: objectIdSchema,
  subject: z.string().trim().min(1).max(160),
  description: z.string().trim().max(5000).optional().or(z.literal('')),
  dueAt: dueAtSchema,
  assignedPerson: objectIdSchema,
});

export const updateFollowUpSchema = z.object({
  subject: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(5000).optional().or(z.literal('')),
  assignedPerson: objectIdSchema.optional(),
});

export const rescheduleFollowUpSchema = z.object({
  dueAt: dueAtSchema,
  note: z.string().trim().max(5000).optional(),
});

export const completeFollowUpSchema = z.object({
  completionNotes: z.string().trim().max(5000).optional(),
});

export const cancelFollowUpSchema = z.object({
  note: z.string().trim().max(5000).optional(),
});

export const followUpQuerySchema = z.object({
  search: z.preprocess(emptyQueryValue, z.string().trim().max(200).optional()),
  status: z.preprocess(emptyQueryValue, z.enum(FOLLOW_UP_STATUSES).optional()),
  effectiveStatus: z.preprocess(emptyQueryValue, z.enum(['Pending', 'Completed', 'Cancelled', 'Overdue', 'Today', 'Upcoming']).optional()),
  targetType: z.preprocess(emptyQueryValue, z.enum(FOLLOW_UP_TARGET_TYPES).optional()),
  targetId: z.preprocess(emptyQueryValue, objectIdSchema.optional()),
  assignedPerson: z.preprocess(emptyQueryValue, objectIdSchema.optional()),
  dateFrom: z.preprocess(emptyQueryValue, z.string().datetime({ offset: true }).optional().or(z.coerce.date().transform((value) => value.toISOString()).optional())),
  dateTo: z.preprocess(emptyQueryValue, z.string().datetime({ offset: true }).optional().or(z.coerce.date().transform((value) => value.toISOString()).optional())),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.enum(['dueAt', 'createdAt', 'updatedAt']).default('dueAt'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export type CreateFollowUpInput = z.infer<typeof createFollowUpSchema>;
export type UpdateFollowUpInput = z.infer<typeof updateFollowUpSchema>;
export type FollowUpQuery = z.infer<typeof followUpQuerySchema>;
