import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export interface AuthPayload { sub: string; role: 'administrator'; }

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const token = req.cookies?.auth_token as string | undefined;
  if (!token) throw new AppError(401, 'Authentication required', 'UNAUTHENTICATED');
  if (!env.JWT_SECRET) throw new AppError(500, 'Authentication is not configured', 'AUTH_CONFIG_ERROR');

  try {
    req.auth = jwt.verify(token, env.JWT_SECRET) as AuthPayload;
    next();
  } catch {
    throw new AppError(401, 'Session is invalid or expired', 'INVALID_SESSION');
  }
}
