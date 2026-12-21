import mongoose, { Document, Schema } from 'mongoose';

export const FOLLOW_UP_STATUSES = ['Pending', 'Completed', 'Cancelled'] as const;
export const FOLLOW_UP_TARGET_TYPES = ['Lead', 'Customer'] as const;
export const FOLLOW_UP_HISTORY_ACTIONS = ['created', 'rescheduled', 'completed', 'cancelled', 'updated'] as const;

export type FollowUpStatus = typeof FOLLOW_UP_STATUSES[number];
export type FollowUpTargetType = typeof FOLLOW_UP_TARGET_TYPES[number];
export type FollowUpHistoryAction = typeof FOLLOW_UP_HISTORY_ACTIONS[number];

export interface FollowUpHistoryEntry {
  action: FollowUpHistoryAction;
  at: Date;
  actor: mongoose.Types.ObjectId;
  note?: string;
  previousDueAt?: Date;
  dueAt?: Date;
}

export interface FollowUpDocument extends Document {
  targetType: FollowUpTargetType;
  target: mongoose.Types.ObjectId;
  subject: string;
  description?: string;
  dueAt: Date;
  assignedPerson: mongoose.Types.ObjectId;
  status: FollowUpStatus;
  completionNotes?: string;
  completedAt?: Date;
  cancelledAt?: Date;
  rescheduledAt?: Date;
  history: FollowUpHistoryEntry[];
}

const historySchema = new Schema<FollowUpHistoryEntry>({
  action: { type: String, enum: FOLLOW_UP_HISTORY_ACTIONS, required: true },
  at: { type: Date, required: true, default: Date.now },
  actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  note: { type: String, trim: true, maxlength: 5000 },
  previousDueAt: { type: Date },
  dueAt: { type: Date },
}, { _id: false });

const followUpSchema = new Schema<FollowUpDocument>({
  targetType: { type: String, enum: FOLLOW_UP_TARGET_TYPES, required: true },
  target: { type: Schema.Types.ObjectId, required: true },
  subject: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 5000 },
  dueAt: { type: Date, required: true },
  assignedPerson: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: FOLLOW_UP_STATUSES, required: true, default: 'Pending' },
  completionNotes: { type: String, trim: true, maxlength: 5000 },
  completedAt: { type: Date },
  cancelledAt: { type: Date },
  rescheduledAt: { type: Date },
  history: { type: [historySchema], default: [] },
}, { timestamps: true });

followUpSchema.index({ targetType: 1, target: 1, dueAt: -1 });
followUpSchema.index({ assignedPerson: 1, status: 1, dueAt: 1 });
followUpSchema.index({ status: 1, dueAt: 1 });
followUpSchema.index({ subject: 'text', description: 'text' });

export const FollowUp = mongoose.model<FollowUpDocument>('FollowUp', followUpSchema);
