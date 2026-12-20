import { Router } from 'express';
import { getSettings, updateSettings } from '../controllers/settingsController.js';
import { requireAuth } from '../middleware/auth.js';

export const settingsRoutes = Router();
settingsRoutes.use(requireAuth);
settingsRoutes.get('/', getSettings);
settingsRoutes.put('/', updateSettings);
