import { z } from 'zod';

export const businessSettingsSchema = z.object({
  businessName: z.string().trim().min(1).max(160), tagline: z.string().trim().min(1).max(160),
  email: z.string().trim().toLowerCase().email(), phone: z.string().trim().min(5).max(30),
  internationalPhone: z.string().trim().min(5).max(30), website: z.string().url().trim(),
  address: z.string().trim().max(300), country: z.string().trim().min(1).max(100),
  currency: z.string().trim().length(3).toUpperCase(), timezone: z.string().trim().min(1).max(100),
  defaultQuotationTerms: z.string().trim().max(5000).optional(), taxEnabled: z.boolean().optional(),
  taxRate: z.number().finite().min(0).max(100).optional(), aiEnabled: z.boolean().optional(), aiDraftOnly: z.boolean().optional(),
  notificationPreferences: z.record(z.string(), z.boolean()).optional(),
});
