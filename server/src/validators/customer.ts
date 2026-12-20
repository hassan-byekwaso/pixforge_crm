import { z } from 'zod';

export const customerSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  companyName: z.string().trim().max(160).optional().or(z.literal('')),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal('')),
  phone: z.string().trim().max(160).optional().or(z.literal('')),
  whatsapp: z.string().trim().max(160).optional().or(z.literal('')),
  location: z.string().trim().max(160).optional().or(z.literal('')),
  country: z.string().trim().min(1).max(100).default('Kenya'),
  customerType: z.enum(['Individual', 'Business', 'Returning customer', 'Potential customer']).default('Potential customer'),
  sourcePlatform: z.string().trim().min(1).max(100).default('Manual'),
  status: z.enum(['Active', 'Inactive']).default('Active'),
  notes: z.string().trim().max(5000).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
});
