import mongoose, { Document, Schema } from 'mongoose';

export interface BusinessSettingsDocument extends Document {
  key: 'primary'; businessName: string; tagline: string; email: string; phone: string;
  internationalPhone: string; website: string; address: string; country: string; currency: string; timezone: string;
  defaultQuotationTerms: string; taxEnabled: boolean; taxRate: number; aiEnabled: boolean; aiDraftOnly: boolean; notificationPreferences: Record<string, boolean>;
}

const schema = new Schema<BusinessSettingsDocument>({
  key: { type: String, enum: ['primary'], default: 'primary', required: true, unique: true },
  businessName: { type: String, required: true, default: 'PixForge Technologies' },
  tagline: { type: String, default: 'Design. Develop. Deliver.' },
  email: { type: String, required: true, default: 'pixforgetechnologies@gmail.com' },
  phone: { type: String, required: true, default: '0773030799' },
  internationalPhone: { type: String, required: true, default: '+254773030799' },
  website: { type: String, default: 'https://pixforge-technologies.vercel.app/' },
  address: { type: String, default: '' }, country: { type: String, default: 'Kenya' },
  currency: { type: String, default: 'KES' }, timezone: { type: String, default: 'Africa/Nairobi' },
  defaultQuotationTerms: { type: String, default: 'Payment terms and scope will be confirmed before project commencement.' },
  taxEnabled: { type: Boolean, default: false }, taxRate: { type: Number, default: 0, min: 0, max: 100 },
  aiEnabled: { type: Boolean, default: false }, aiDraftOnly: { type: Boolean, default: true },
  notificationPreferences: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: true });

export const BusinessSettings = mongoose.model<BusinessSettingsDocument>('BusinessSettings', schema);
