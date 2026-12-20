import { Router } from 'express';
import { createCustomer, deleteCustomer, getCustomer, listCustomers, updateCustomer } from '../controllers/customerController.js';
import { requireAuth } from '../middleware/auth.js';

export const customerRoutes = Router();
customerRoutes.use(requireAuth);
customerRoutes.get('/', listCustomers);
customerRoutes.post('/', createCustomer);
customerRoutes.get('/:id', getCustomer);
customerRoutes.put('/:id', updateCustomer);
customerRoutes.delete('/:id', deleteCustomer);
