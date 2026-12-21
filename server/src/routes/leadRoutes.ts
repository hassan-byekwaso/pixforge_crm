import { Router } from 'express';
import { createLead, deleteLead, getLead, listLeads, updateLead } from '../controllers/leadController.js';
import { requireAuth } from '../middleware/auth.js';

export const leadRoutes = Router();
leadRoutes.use(requireAuth);
leadRoutes.get('/', listLeads);
leadRoutes.post('/', createLead);
leadRoutes.get('/:id', getLead);
leadRoutes.put('/:id', updateLead);
leadRoutes.delete('/:id', deleteLead);