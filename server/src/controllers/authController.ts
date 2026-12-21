import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/errors.js';
import { changePasswordSchema, loginSchema } from '../validators/auth.js';

function setAuthCookie(res: Response, userId: string, sessionVersion: number): void {
  if (!env.JWT_SECRET) throw new AppError(500, 'Authentication is not configured', 'AUTH_CONFIG_ERROR');
  const token = jwt.sign({ sub: userId, role: 'administrator', sessionVersion }, env.JWT_SECRET, { expiresIn: '8h' });
  res.cookie('auth_token', token, {
    httpOnly: true, secure: env.COOKIE_SECURE === 'true', sameSite: 'lax',
    maxAge: 8 * 60 * 60 * 1000, path: '/',
  });
}

export async function login(req: Request, res: Response): Promise<void> {
  const input = loginSchema.parse(req.body);
  const user = await User.findOne({ email: input.email, isActive: true }).select('+passwordHash');
  if (!user || !(await user.comparePassword(input.password))) {
    throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }
  setAuthCookie(res, user.id, user.sessionVersion);
  res.json({ success: true, data: { id: user.id, name: user.name, email: user.email, role: user.role } });
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.clearCookie('auth_token', { httpOnly: true, secure: env.COOKIE_SECURE === 'true', sameSite: 'lax', path: '/' });
  res.json({ success: true, data: null });
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = await User.findById(req.auth?.sub);
  if (!user) throw new AppError(401, 'Session account no longer exists', 'USER_NOT_FOUND');
  res.json({ success: true, data: { id: user.id, name: user.name, email: user.email, role: user.role } });
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const input = changePasswordSchema.parse(req.body);
  const user = await User.findById(req.auth?.sub).select('+passwordHash');
  if (!user) throw new AppError(404, 'Administrator account not found', 'USER_NOT_FOUND');
  if (!(await user.comparePassword(input.currentPassword))) throw new AppError(400, 'Current password is incorrect', 'INVALID_PASSWORD');
  user.passwordHash = await User.hashPassword(input.newPassword);
  user.sessionVersion = (user.sessionVersion ?? 0) + 1;
  await user.save();
  res.clearCookie('auth_token', { httpOnly: true, secure: env.COOKIE_SECURE === 'true', sameSite: 'lax', path: '/' });
  res.json({ success: true, data: null });
}
