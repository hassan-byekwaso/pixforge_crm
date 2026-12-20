import bcrypt from 'bcryptjs';
import mongoose, { Document, Model, Schema } from 'mongoose';

export interface UserDocument extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: 'administrator';
  isActive: boolean;
  comparePassword(password: string): Promise<boolean>;
}

interface UserModel extends Model<UserDocument> { hashPassword(password: string): Promise<string>; }

const userSchema = new Schema<UserDocument, UserModel>({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['administrator'], default: 'administrator', required: true },
  isActive: { type: Boolean, default: true },
}, { timestamps: true });

userSchema.methods.comparePassword = function (password: string): Promise<boolean> {
  return bcrypt.compare(password, this.passwordHash);
};
userSchema.statics.hashPassword = (password: string): Promise<string> => bcrypt.hash(password, 12);

export const User = mongoose.model<UserDocument, UserModel>('User', userSchema);
