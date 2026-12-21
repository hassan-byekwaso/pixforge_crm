import mongoose from 'mongoose';
import type { Request, Response } from 'express';
import { ActivityLog } from '../models/ActivityLog.js';
import { Customer, type CustomerDocument } from '../models/Customer.js';
import { Lead, type LeadStatus } from '../models/Lead.js';
import { AppError } from '../utils/errors.js';
import { convertLeadSchema, createLeadSchema, leadIdSchema, leadQuerySchema, updateLeadSchema } from '../validators/lead.js';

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

export async function convertLead(req: Request, res: Response): Promise<void> {
  const id = leadIdSchema.parse(req.params.id);
  const input = convertLeadSchema.parse(req.body);
  if (!input.createCustomer && !input.existingCustomerId) {
    throw new AppError(400, 'Provide existingCustomerId or set createCustomer to true', 'CONVERSION_TARGET_REQUIRED');
  }

  const lead = await Lead.findById(id);
  if (!lead) throw new AppError(404, 'Lead not found', 'LEAD_NOT_FOUND');
  if (lead.status !== 'Won') throw new AppError(409, 'Only won leads can be converted', 'LEAD_NOT_WON');

  if (lead.convertedToCustomer) {
    const customer = await Customer.findById(lead.convertedToCustomer);
    if (!customer) throw new AppError(404, 'Converted customer not found', 'CUSTOMER_NOT_FOUND');
    res.json({ success: true, data: {
      lead, customer,
      conversion: { idempotent: true, customerReference: customer._id.toString(), convertedAt: lead.convertedAt, mode: lead.conversionMode },
    } });
    return;
  }

  const lockId = new mongoose.Types.ObjectId();
  const lockClaim = await Lead.findOneAndUpdate(
    { _id: id, status: 'Won', convertedToCustomer: { $exists: false }, conversionLockId: { $exists: false } },
    { $set: { conversionLockId: lockId, conversionLockAt: new Date() } },
    { returnDocument: 'after' },
  );

  if (!lockClaim) {
    const current = await Lead.findById(id);
    if (current?.convertedToCustomer) {
      const customer = await Customer.findById(current.convertedToCustomer);
      if (customer) {
        res.json({ success: true, data: {
          lead: current, customer,
          conversion: { idempotent: true, customerReference: customer._id.toString(), convertedAt: current.convertedAt, mode: current.conversionMode },
        } });
        return;
      }
    }
    throw new AppError(409, 'Lead conversion is already in progress', 'CONVERSION_IN_PROGRESS');
  }

  const session = await mongoose.startSession();
  try {
    let customer: (CustomerDocument & { _id: mongoose.Types.ObjectId }) | null | undefined;
    let mode: 'Created customer' | 'Linked customer' | undefined;

    await session.withTransaction(async () => {
      if (input.existingCustomerId) {
        customer = await Customer.findById(input.existingCustomerId).session(session);
        if (!customer) throw new AppError(404, 'Existing customer not found', 'CUSTOMER_NOT_FOUND');
        mode = 'Linked customer';

        const convertedAt = new Date();
        lockClaim.convertedToCustomer = customer._id;
        lockClaim.convertedAt = convertedAt;
        lockClaim.convertedBy = new mongoose.Types.ObjectId(req.auth!.sub);
        lockClaim.conversionMode = mode;
        lockClaim.conversionLockId = undefined;
        lockClaim.conversionLockAt = undefined;
        await lockClaim.save({ session });
        await ActivityLog.create([{
          actor: req.auth!.sub,
          action: 'lead.converted',
          entityType: 'Lead',
          entityId: lockClaim.id,
          metadata: { customerId: customer._id.toString(), mode },
        }], { session });
        return;
      }

      const duplicateFilter: Record<string, unknown>[] = [];
      if (lead.email) duplicateFilter.push({ email: lead.email.toLowerCase() });
      if (lead.phone) duplicateFilter.push({ phone: lead.phone.trim() });
      if (lead.fullName) duplicateFilter.push({ fullName: lead.fullName, ...(lead.companyName ? { companyName: lead.companyName } : {}) });

      const duplicate = duplicateFilter.length > 0
        ? await Customer.findOne({ $or: duplicateFilter }).session(session)
        : null;
      if (duplicate) {
        throw new AppError(409, 'A matching customer already exists; link existingCustomerId to reuse it', 'DUPLICATE_CUSTOMER');
      }

      [customer] = await Customer.create([{
        fullName: lead.fullName,
        companyName: lead.companyName,
        email: lead.email,
        phone: lead.phone,
        location: lead.location,
        country: lead.country,
        customerType: 'Returning customer',
        sourcePlatform: lead.source,
        status: 'Active',
        notes: lead.projectDescription || lead.notes,
        tags: ['Converted lead'],
      }], { session });
      if (!customer) throw new AppError(500, 'Customer creation did not return a record', 'CUSTOMER_CREATE_FAILED');
      mode = 'Created customer';

      const convertedAt = new Date();
      lockClaim.convertedToCustomer = customer._id;
      lockClaim.convertedAt = convertedAt;
      lockClaim.convertedBy = new mongoose.Types.ObjectId(req.auth!.sub);
      lockClaim.conversionMode = mode;
      lockClaim.conversionLockId = undefined;
      lockClaim.conversionLockAt = undefined;
      await lockClaim.save({ session });

      await ActivityLog.create([{
        actor: req.auth!.sub,
        action: 'lead.converted',
        entityType: 'Lead',
        entityId: lockClaim.id,
        metadata: { customerId: customer._id.toString(), mode },
      }], { session });
    });

    if (!customer || !mode) throw new AppError(500, 'Conversion did not produce a customer', 'CONVERSION_RESULT_MISSING');
    const convertedAt = lockClaim.convertedAt;
    res.status(201).json({ success: true, data: {
      lead: lockClaim,
      customer,
      conversion: { idempotent: false, customerReference: customer._id.toString(), convertedAt, mode },
    } });
  } catch (error) {
    await Lead.updateOne({ _id: id, conversionLockId: lockId }, { $unset: { conversionLockId: 1, conversionLockAt: 1 } });
    throw error;
  } finally {
    await session.endSession();
  }
}