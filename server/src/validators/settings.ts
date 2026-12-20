import { z } from 'zod';

export const businessSettingsSchema = z.object({
  businessName: z.string().trim().min(1).max(160), tagline: z.string().trim().min(1).max(160),
  email: z.string().trim().toLowerCase().email(), phone: z.string().trim().min(5).max(30),
  internationalPhone: z.string().trim().min(5).max(30), website: z.string().url().trim(),
  address: z.string().trim().max(300), country: z.string().trim().min(1).max(100),
  currency: z.string().trim().length(3).toUpperCase(), timezone: z.string().trim().min(1).max(100),
});
