import type { Request, Response } from 'express';
import { Customer } from '../models/Customer.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { AppError } from '../utils/errors.js';
import { customerSchema } from '../validators/customer.js';

export async function listCustomers(req: Request, res: Response): Promise<void> {
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20)));
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const filter: Record<string, unknown> = {};
  if (search) filter.$text = { $search: search };
  if (status === 'Active' || status === 'Inactive') filter.status = status;

  const [items, total] = await Promise.all([
    Customer.find(filter).sort(search ? { score: { $meta: 'textScore' } } : { createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Customer.countDocuments(filter),
  ]);
  res.json({ success: true, data: items, meta: { page, limit, total, pages: Math.ceil(total / limit) } });
}

export async function getCustomer(req: Request, res: Response): Promise<void> {
  const customer = await Customer.findById(req.params.id);
  if (!customer) throw new AppError(404, 'Customer not found', 'CUSTOMER_NOT_FOUND');
  res.json({ success: true, data: customer });
}

export async function createCustomer(req: Request, res: Response): Promise<void> {
  const input = customerSchema.parse(req.body);
  const customer = await Customer.create(input);
  await ActivityLog.create({ actor: req.auth!.sub, action: 'customer.created', entityType: 'Customer', entityId: customer.id });
  res.status(201).json({ success: true, data: customer });
}

export async function updateCustomer(req: Request, res: Response): Promise<void> {
  const input = customerSchema.parse(req.body);
  const customer = await Customer.findByIdAndUpdate(req.params.id, input, { returnDocument: 'after', runValidators: true });
  if (!customer) throw new AppError(404, 'Customer not found', 'CUSTOMER_NOT_FOUND');
  await ActivityLog.create({ actor: req.auth!.sub, action: 'customer.updated', entityType: 'Customer', entityId: customer.id });
  res.json({ success: true, data: customer });
}

export async function deleteCustomer(req: Request, res: Response): Promise<void> {
  const customer = await Customer.findByIdAndDelete(req.params.id);
  if (!customer) throw new AppError(404, 'Customer not found', 'CUSTOMER_NOT_FOUND');
  await ActivityLog.create({ actor: req.auth!.sub, action: 'customer.deleted', entityType: 'Customer', entityId: customer.id });
  res.json({ success: true, data: null });
}
