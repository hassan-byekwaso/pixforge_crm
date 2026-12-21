import { Router } from 'express';
import {
  cancelFollowUp,
  completeFollowUp,
  createFollowUp,
  getFollowUp,
  listFollowUps,
  rescheduleFollowUp,
  updateFollowUp,
} from '../controllers/followUpController.js';
import { requireAuth } from '../middleware/auth.js';

export const followUpRoutes = Router();
followUpRoutes.use(requireAuth);
followUpRoutes.get('/', listFollowUps);
followUpRoutes.post('/', createFollowUp);
followUpRoutes.get('/:id', getFollowUp);
followUpRoutes.put('/:id', updateFollowUp);
followUpRoutes.post('/:id/reschedule', rescheduleFollowUp);
followUpRoutes.post('/:id/complete', completeFollowUp);
followUpRoutes.post('/:id/cancel', cancelFollowUp);
