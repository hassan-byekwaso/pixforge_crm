import mongoose, { Document, Schema } from 'mongoose';

export type CustomerType = 'Individual' | 'Business' | 'Returning customer' | 'Potential customer';
export interface CustomerDocument extends Document {
  fullName: string; companyName?: string; email?: string; phone?: string; whatsapp?: string;
  location?: string; country: string; customerType: CustomerType; sourcePlatform: string;
  status: 'Active' | 'Inactive'; notes?: string; tags: string[];
}

const customerSchema = new Schema<CustomerDocument>({
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  companyName: { type: String, trim: true, maxlength: 160 },
  email: { type: String, trim: true, lowercase: true, sparse: true },
  phone: { type: String, trim: true, sparse: true },
  whatsapp: { type: String, trim: true },
  location: { type: String, trim: true, maxlength: 160 },
  country: { type: String, trim: true, default: 'Kenya', maxlength: 100 },
  customerType: { type: String, enum: ['Individual', 'Business', 'Returning customer', 'Potential customer'], default: 'Potential customer' },
  sourcePlatform: { type: String, trim: true, default: 'Manual' },
  status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
  notes: { type: String, maxlength: 5000 },
  tags: { type: [String], default: [] },
}, { timestamps: true });

customerSchema.index({ fullName: 'text', companyName: 'text', email: 'text', phone: 'text' });
customerSchema.index({ email: 1 }, { sparse: true });
customerSchema.index({ phone: 1 }, { sparse: true });
customerSchema.index({ status: 1, customerType: 1, createdAt: -1 });

export const Customer = mongoose.model<CustomerDocument>('Customer', customerSchema);
