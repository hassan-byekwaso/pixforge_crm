import mongoose, { Document, Schema } from 'mongoose';

export const LEAD_STATUSES = ['New', 'Contacted', 'Qualified', 'Proposal Sent', 'Negotiation', 'Won', 'Lost'] as const;
export const LEAD_SOURCES = ['Website', 'WhatsApp', 'Facebook', 'Instagram', 'TikTok', 'Referral', 'Direct Contact', 'Email', 'Other'] as const;
export const LEAD_PRIORITIES = ['Low', 'Medium', 'High'] as const;

export type LeadStatus = typeof LEAD_STATUSES[number];
export type LeadSource = typeof LEAD_SOURCES[number];
export type LeadPriority = typeof LEAD_PRIORITIES[number];

export interface LeadStageChange {
  from: LeadStatus;
  to: LeadStatus;
  changedAt: Date;
  changedBy: mongoose.Types.ObjectId;
}

export interface LeadDocument extends Document {
  fullName: string;
  companyName?: string;
  email?: string;
  phone?: string;
  location?: string;
  country: string;
  source: LeadSource;
  requestedService: string;
  projectDescription: string;
  estimatedBudgetKes?: number;
  assignedPerson?: mongoose.Types.ObjectId;
  status: LeadStatus;
  priority: LeadPriority;
  nextFollowUpAt?: Date;
  notes?: string;
  stageHistory: LeadStageChange[];
  convertedToCustomer?: mongoose.Types.ObjectId;
  convertedAt?: Date;
  convertedBy?: mongoose.Types.ObjectId;
  conversionMode?: 'Created customer' | 'Linked customer';
  conversionLockId?: mongoose.Types.ObjectId;
  conversionLockAt?: Date;
}

const stageChangeSchema = new Schema<LeadStageChange>({
  from: { type: String, enum: LEAD_STATUSES, required: true },
  to: { type: String, enum: LEAD_STATUSES, required: true },
  changedAt: { type: Date, required: true, default: Date.now },
  changedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { _id: false });

const leadSchema = new Schema<LeadDocument>({
  fullName: { type: String, required: true, trim: true, maxlength: 120 },
  companyName: { type: String, trim: true, maxlength: 160 },
  email: { type: String, trim: true, lowercase: true, maxlength: 254, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  phone: { type: String, trim: true, maxlength: 32, match: /^\+?[0-9][0-9\s().-]{4,30}$/ },
  location: { type: String, trim: true, maxlength: 160 },
  country: { type: String, required: true, trim: true, default: 'Kenya', maxlength: 100 },
  source: { type: String, required: true, enum: LEAD_SOURCES },
  requestedService: { type: String, required: true, trim: true, maxlength: 120 },
  projectDescription: { type: String, trim: true, default: '', maxlength: 5000 },
  estimatedBudgetKes: { type: Number, min: 0, max: Number.MAX_SAFE_INTEGER },
  assignedPerson: { type: Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, required: true, enum: LEAD_STATUSES, default: 'New' },
  priority: { type: String, required: true, enum: LEAD_PRIORITIES, default: 'Medium' },
  nextFollowUpAt: { type: Date },
  notes: { type: String, trim: true, maxlength: 5000 },
  stageHistory: { type: [stageChangeSchema], default: [] },
  convertedToCustomer: { type: Schema.Types.ObjectId, ref: 'Customer' },
  convertedAt: { type: Date },
  convertedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  conversionMode: { type: String, enum: ['Created customer', 'Linked customer'] },
  conversionLockId: { type: Schema.Types.ObjectId },
  conversionLockAt: { type: Date },
}, { timestamps: true });

leadSchema.index({ fullName: 'text', companyName: 'text', email: 'text', phone: 'text', requestedService: 'text', projectDescription: 'text' });
leadSchema.index({ status: 1, priority: 1, createdAt: -1 });
leadSchema.index({ source: 1, createdAt: -1 });
leadSchema.index({ requestedService: 1, createdAt: -1 });
leadSchema.index({ nextFollowUpAt: 1, status: 1 });
leadSchema.index({ assignedPerson: 1, status: 1 });
leadSchema.index({ convertedToCustomer: 1 }, { sparse: true });
leadSchema.index({ conversionLockId: 1 }, { sparse: true, unique: true });

export const Lead = mongoose.model<LeadDocument>('Lead', leadSchema);