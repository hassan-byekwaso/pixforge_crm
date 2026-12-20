import mongoose, { Document, Schema } from 'mongoose';

export interface ActivityLogDocument extends Document {
  actor: mongoose.Types.ObjectId; action: string; entityType: string;
  entityId?: mongoose.Types.ObjectId; metadata?: Record<string, unknown>;
}

const activityLogSchema = new Schema<ActivityLogDocument>({
  actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  action: { type: String, required: true },
  entityType: { type: String, required: true },
  entityId: { type: Schema.Types.ObjectId },
  metadata: { type: Schema.Types.Mixed },
}, { timestamps: true });
activityLogSchema.index({ createdAt: -1 });

export const ActivityLog = mongoose.model<ActivityLogDocument>('ActivityLog', activityLogSchema);
