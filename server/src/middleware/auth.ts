import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { User } from '../models/User.js';

export interface AuthPayload { sub: string; role: 'administrator'; sessionVersion: number; }

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.auth_token as string | undefined;
  if (!token) throw new AppError(401, 'Authentication required', 'UNAUTHENTICATED');
  if (!env.JWT_SECRET) throw new AppError(500, 'Authentication is not configured', 'AUTH_CONFIG_ERROR');

  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as AuthPayload;
    const user = await User.findById(payload.sub).select('role isActive sessionVersion');
    if (!user || !user.isActive || user.role !== payload.role || user.sessionVersion !== payload.sessionVersion) {
      throw new AppError(401, 'Session is invalid or expired', 'INVALID_SESSION');
    }
    req.auth = payload;
    next();
  } catch {
    throw new AppError(401, 'Session is invalid or expired', 'INVALID_SESSION');
  }
}
