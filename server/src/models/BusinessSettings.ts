import mongoose, { Document, Schema } from 'mongoose';

export interface BusinessSettingsDocument extends Document {
  key: 'primary'; businessName: string; tagline: string; email: string; phone: string;
  internationalPhone: string; website: string; address: string; country: string; currency: string; timezone: string;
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
}, { timestamps: true });

export const BusinessSettings = mongoose.model<BusinessSettingsDocument>('BusinessSettings', schema);
