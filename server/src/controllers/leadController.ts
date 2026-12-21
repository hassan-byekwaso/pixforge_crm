import mongoose from 'mongoose';
import type { Request, Response } from 'express';
import { ActivityLog } from '../models/ActivityLog.js';
import { Lead, type LeadStatus } from '../models/Lead.js';
import { AppError } from '../utils/errors.js';
import { createLeadSchema, leadIdSchema, leadQuerySchema, updateLeadSchema } from '../validators/lead.js';

const allowedTransitions: Record<LeadStatus, readonly LeadStatus[]> = {
  New: ['Contacted', 'Lost'],
  Contacted: ['Qualified', 'Lost'],
  Qualified: ['Proposal Sent', 'Lost'],
  'Proposal Sent': ['Negotiation', 'Won', 'Lost'],
  Negotiation: ['Won', 'Lost'],
  Won: [],
  Lost: [],
};

export async function listLeads(req: Request, res: Response): Promise<void> {
  const query = leadQuerySchema.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (query.search) filter.$text = { $search: query.search };
  if (query.status) filter.status = query.status;
  if (query.source) filter.source = query.source;
  if (query.priority) filter.priority = query.priority;
  if (query.requestedService) filter.requestedService = query.requestedService;

  const direction = query.sortOrder === 'asc' ? 1 : -1;
  const sort: Record<string, 1 | -1 | { $meta: 'textScore' }> = {};
  if (query.search) sort.score = { $meta: 'textScore' };
  sort[query.sortBy] = direction;
  const [items, total] = await Promise.all([
    Lead.find(filter).sort(sort).skip((query.page - 1) * query.limit).limit(query.limit),
    Lead.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: items,
    meta: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) },
  });
}

export async function getLead(req: Request, res: Response): Promise<void> {
  const id = leadIdSchema.parse(req.params.id);
  const lead = await Lead.findById(id);
  if (!lead) throw new AppError(404, 'Lead not found', 'LEAD_NOT_FOUND');
  res.json({ success: true, data: lead });
}

export async function createLead(req: Request, res: Response): Promise<void> {
  const input = createLeadSchema.parse(req.body);
  const lead = await Lead.create(input);
  await ActivityLog.create({ actor: req.auth!.sub, action: 'lead.created', entityType: 'Lead', entityId: lead.id });
  res.status(201).json({ success: true, data: lead });
}

export async function updateLead(req: Request, res: Response): Promise<void> {
  const id = leadIdSchema.parse(req.params.id);
  const input = updateLeadSchema.parse(req.body);
  const lead = await Lead.findById(id);
  if (!lead) throw new AppError(404, 'Lead not found', 'LEAD_NOT_FOUND');

  const previousStatus = lead.status;
  if (input.status !== previousStatus) {
    if (!allowedTransitions[previousStatus].includes(input.status)) {
      throw new AppError(409, `Cannot move a lead from ${previousStatus} to ${input.status}`, 'INVALID_LEAD_TRANSITION');
    }
    lead.stageHistory.push({
      from: previousStatus,
      to: input.status,
      changedAt: new Date(),
      changedBy: new mongoose.Types.ObjectId(req.auth!.sub),
    });
  }

  lead.set(input);
  await lead.save();
  await ActivityLog.create({ actor: req.auth!.sub, action: 'lead.updated', entityType: 'Lead', entityId: lead.id });
  res.json({ success: true, data: lead });
}

export async function deleteLead(req: Request, res: Response): Promise<void> {
  const id = leadIdSchema.parse(req.params.id);
  const lead = await Lead.findByIdAndDelete(id);
  if (!lead) throw new AppError(404, 'Lead not found', 'LEAD_NOT_FOUND');
  await ActivityLog.create({ actor: req.auth!.sub, action: 'lead.deleted', entityType: 'Lead', entityId: lead.id });
  res.json({ success: true, data: null });
}