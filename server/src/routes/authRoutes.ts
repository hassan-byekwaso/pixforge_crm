import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { changePassword, login, logout, me } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';

export const authRoutes = Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

authRoutes.post('/login', loginLimiter, login);
authRoutes.post('/logout', requireAuth, logout);
authRoutes.get('/me', requireAuth, me);
authRoutes.post('/change-password', requireAuth, changePassword);
