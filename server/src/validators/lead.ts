import { z } from 'zod';
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES } from '../models/Lead.js';

const emptyQueryValue = (value: unknown) => typeof value === 'string' && value.trim() === '' ? undefined : value;

const optionalEmailSchema = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().trim().toLowerCase().email().max(254).optional(),
);

const optionalPhoneSchema = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().trim().min(5).max(32).regex(/^\+?[0-9][0-9\s().-]*$/, 'Enter a valid phone number').optional(),
);

const optionalAssignedPersonSchema = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().regex(/^[a-f\d]{24}$/i, 'Assigned person must be a valid user ID').optional(),
);

const optionalFollowUpDateSchema = z.preprocess(
  (value) => typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.coerce.date().optional(),
);

const leadFields = {
  fullName: z.string().trim().min(1).max(120),
  companyName: z.string().trim().max(160).optional().or(z.literal('')),
  email: optionalEmailSchema,
  phone: optionalPhoneSchema,
  location: z.string().trim().max(160).optional().or(z.literal('')),
  country: z.string().trim().min(1).max(100).default('Kenya'),
  source: z.enum(LEAD_SOURCES),
  requestedService: z.string().trim().min(1).max(120),
  projectDescription: z.string().trim().max(5000).default(''),
  estimatedBudgetKes: z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  assignedPerson: optionalAssignedPersonSchema,
  status: z.enum(LEAD_STATUSES).default('New'),
  priority: z.enum(LEAD_PRIORITIES).default('Medium'),
  nextFollowUpAt: optionalFollowUpDateSchema,
  notes: z.string().trim().max(5000).optional(),
};

export const createLeadSchema = z.object(leadFields);
export const updateLeadSchema = createLeadSchema.extend({ status: z.enum(LEAD_STATUSES) });

export const leadQuerySchema = z.object({
  search: z.preprocess(emptyQueryValue, z.string().trim().max(200).optional()),
  status: z.preprocess(emptyQueryValue, z.enum(LEAD_STATUSES).optional()),
  source: z.preprocess(emptyQueryValue, z.enum(LEAD_SOURCES).optional()),
  priority: z.preprocess(emptyQueryValue, z.enum(LEAD_PRIORITIES).optional()),
  requestedService: z.preprocess(emptyQueryValue, z.string().trim().max(120).optional()),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.enum(['createdAt', 'nextFollowUpAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const leadIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid lead ID');

export const convertLeadSchema = z.object({
  existingCustomerId: z.string().regex(/^[a-f\d]{24}$/i, 'Existing customer ID must be a valid ID').optional(),
  createCustomer: z.boolean().optional().default(false),
}).superRefine((value, context) => {
  if (value.createCustomer && value.existingCustomerId) {
    context.addIssue({ code: 'custom', message: 'Choose either createCustomer or existingCustomerId, not both', path: ['createCustomer'] });
  }
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;
export type LeadQuery = z.infer<typeof leadQuerySchema>;