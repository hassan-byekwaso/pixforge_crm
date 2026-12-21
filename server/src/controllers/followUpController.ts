import mongoose from 'mongoose';
import type { Request, Response } from 'express';
import { ActivityLog } from '../models/ActivityLog.js';
import { Customer } from '../models/Customer.js';
import { FollowUp, type FollowUpDocument } from '../models/FollowUp.js';
import { Lead } from '../models/Lead.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/errors.js';
import {
  cancelFollowUpSchema,
  completeFollowUpSchema,
  createFollowUpSchema,
  followUpQuerySchema,
  rescheduleFollowUpSchema,
  updateFollowUpSchema,
} from '../validators/followUp.js';

const objectIdPattern = /^[a-f\d]{24}$/i;

function invalidId(_id: string): never {
  throw new AppError(400, 'Invalid follow-up ID', 'VALIDATION_ERROR');
}

function followUpId(id: unknown): string {
  if (typeof id !== 'string' || !objectIdPattern.test(id)) invalidId(typeof id === 'string' ? id : '');
  return id;
}

function actorId(req: Request): mongoose.Types.ObjectId {
  return new mongoose.Types.ObjectId(req.auth!.sub);
}

function nairobiDateParts(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value('year'), month: value('month'), day: value('day') };
}

export function nairobiTodayBounds(now = new Date()): { start: Date; end: Date } {
  const { year, month, day } = nairobiDateParts(now);
  const start = new Date(Date.UTC(year, month - 1, day, -3, 0, 0));
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export function effectiveStatus(followUp: FollowUpDocument, now = new Date()): 'Pending' | 'Completed' | 'Cancelled' | 'Overdue' | 'Today' | 'Upcoming' {
  if (followUp.status === 'Completed') return 'Completed';
  if (followUp.status === 'Cancelled') return 'Cancelled';
  const { start, end } = nairobiTodayBounds(now);
  if (followUp.dueAt.getTime() < start.getTime()) return 'Overdue';
  if (followUp.dueAt.getTime() >= start.getTime() && followUp.dueAt.getTime() < end.getTime()) return 'Today';
  return 'Upcoming';
}

async function requireTarget(type: 'Lead' | 'Customer', id: string): Promise<void> {
  const exists = type === 'Lead'
    ? await Lead.exists({ _id: id })
    : await Customer.exists({ _id: id });
  if (!exists) throw new AppError(404, `${type} not found`, `${type.toUpperCase()}_NOT_FOUND`);
}

async function requireAssignedPerson(id: string): Promise<void> {
  if (!(await User.exists({ _id: id, isActive: true }))) {
    throw new AppError(404, 'Assigned person not found', 'ASSIGNED_PERSON_NOT_FOUND');
  }
}

function publicFollowUp(followUp: FollowUpDocument, now = new Date()) {
  return { ...followUp.toObject(), effectiveStatus: effectiveStatus(followUp, now) };
}

export async function listFollowUps(req: Request, res: Response): Promise<void> {
  const query = followUpQuerySchema.parse(req.query);
  const filter: Record<string, unknown> = {};
  if (query.search) filter.$text = { $search: query.search };
  if (query.status) filter.status = query.status;
  if (query.targetType) filter.targetType = query.targetType;
  if (query.targetId) filter.target = query.targetId;
  if (query.assignedPerson) filter.assignedPerson = query.assignedPerson;
  if (query.dateFrom || query.dateTo) {
    filter.dueAt = {};
    if (query.dateFrom) (filter.dueAt as Record<string, unknown>).$gte = new Date(query.dateFrom);
    if (query.dateTo) (filter.dueAt as Record<string, unknown>).$lte = new Date(query.dateTo);
  }

  const now = new Date();
  const { start, end } = nairobiTodayBounds(now);
  if (query.effectiveStatus === 'Overdue') {
    filter.status = 'Pending';
    filter.dueAt = { ...(filter.dueAt as Record<string, unknown> | undefined), $lt: start };
  } else if (query.effectiveStatus === 'Today') {
    filter.status = 'Pending';
    filter.dueAt = { ...(filter.dueAt as Record<string, unknown> | undefined), $gte: start, $lt: end };
  } else if (query.effectiveStatus === 'Upcoming') {
    filter.status = 'Pending';
    filter.dueAt = { ...(filter.dueAt as Record<string, unknown> | undefined), $gte: end };
  } else if (query.effectiveStatus) {
    filter.status = query.effectiveStatus;
  }

  const direction = query.sortOrder === 'asc' ? 1 : -1;
  const sort: Record<string, 1 | -1 | { $meta: 'textScore' }> = {};
  if (query.search) sort.score = { $meta: 'textScore' };
  sort[query.sortBy] = direction;
  const [items, total] = await Promise.all([
    FollowUp.find(filter).sort(sort).skip((query.page - 1) * query.limit).limit(query.limit),
    FollowUp.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: items.map((item) => publicFollowUp(item, now)),
    meta: { page: query.page, limit: query.limit, total, pages: Math.ceil(total / query.limit) },
  });
}

export async function getFollowUp(req: Request, res: Response): Promise<void> {
  const followUp = await FollowUp.findById(followUpId(req.params.id));
  if (!followUp) throw new AppError(404, 'Follow-up not found', 'FOLLOW_UP_NOT_FOUND');
  res.json({ success: true, data: publicFollowUp(followUp) });
}

export async function createFollowUp(req: Request, res: Response): Promise<void> {
  const input = createFollowUpSchema.parse(req.body);
  await requireTarget(input.targetType, input.targetId);
  await requireAssignedPerson(input.assignedPerson);
  const actor = actorId(req);
  const followUp = await FollowUp.create({
    targetType: input.targetType,
    target: input.targetId,
    subject: input.subject,
    description: input.description || undefined,
    dueAt: input.dueAt,
    assignedPerson: input.assignedPerson,
    status: 'Pending',
    history: [{ action: 'created', at: new Date(), actor, dueAt: input.dueAt }],
  });
  await ActivityLog.create({ actor: req.auth!.sub, action: 'followUp.created', entityType: 'FollowUp', entityId: followUp.id });
  res.status(201).json({ success: true, data: publicFollowUp(followUp) });
}

export async function updateFollowUp(req: Request, res: Response): Promise<void> {
  const followUp = await FollowUp.findById(followUpId(req.params.id));
  if (!followUp) throw new AppError(404, 'Follow-up not found', 'FOLLOW_UP_NOT_FOUND');
  const input = updateFollowUpSchema.parse(req.body);
  if (input.assignedPerson) await requireAssignedPerson(input.assignedPerson);
  followUp.set(input);
  followUp.history.push({ action: 'updated', at: new Date(), actor: actorId(req), note: 'Follow-up details updated' });
  await followUp.save();
  await ActivityLog.create({ actor: req.auth!.sub, action: 'followUp.updated', entityType: 'FollowUp', entityId: followUp.id });
  res.json({ success: true, data: publicFollowUp(followUp) });
}

export async function rescheduleFollowUp(req: Request, res: Response): Promise<void> {
  const followUp = await FollowUp.findById(followUpId(req.params.id));
  if (!followUp) throw new AppError(404, 'Follow-up not found', 'FOLLOW_UP_NOT_FOUND');
  if (followUp.status !== 'Pending') throw new AppError(409, 'Only pending follow-ups can be rescheduled', 'FOLLOW_UP_NOT_PENDING');
  const input = rescheduleFollowUpSchema.parse(req.body);
  const previousDueAt = followUp.dueAt;
  followUp.dueAt = input.dueAt;
  followUp.rescheduledAt = new Date();
  followUp.history.push({ action: 'rescheduled', at: new Date(), actor: actorId(req), previousDueAt, dueAt: input.dueAt, note: input.note });
  await followUp.save();
  await ActivityLog.create({ actor: req.auth!.sub, action: 'followUp.rescheduled', entityType: 'FollowUp', entityId: followUp.id });
  res.json({ success: true, data: publicFollowUp(followUp) });
}

export async function completeFollowUp(req: Request, res: Response): Promise<void> {
  const followUp = await FollowUp.findById(followUpId(req.params.id));
  if (!followUp) throw new AppError(404, 'Follow-up not found', 'FOLLOW_UP_NOT_FOUND');
  if (followUp.status !== 'Pending') throw new AppError(409, 'Follow-up has already been completed or cancelled', 'FOLLOW_UP_ALREADY_FINALIZED');
  const input = completeFollowUpSchema.parse(req.body);
  const completedAt = new Date();
  followUp.status = 'Completed';
  followUp.completedAt = completedAt;
  followUp.completionNotes = input.completionNotes;
  followUp.history.push({ action: 'completed', at: completedAt, actor: actorId(req), note: input.completionNotes });
  await followUp.save();
  await ActivityLog.create({ actor: req.auth!.sub, action: 'followUp.completed', entityType: 'FollowUp', entityId: followUp.id });
  res.json({ success: true, data: publicFollowUp(followUp) });
}

export async function cancelFollowUp(req: Request, res: Response): Promise<void> {
  const followUp = await FollowUp.findById(followUpId(req.params.id));
  if (!followUp) throw new AppError(404, 'Follow-up not found', 'FOLLOW_UP_NOT_FOUND');
  if (followUp.status !== 'Pending') throw new AppError(409, 'Follow-up has already been completed or cancelled', 'FOLLOW_UP_ALREADY_FINALIZED');
  const input = cancelFollowUpSchema.parse(req.body);
  const cancelledAt = new Date();
  followUp.status = 'Cancelled';
  followUp.cancelledAt = cancelledAt;
  followUp.history.push({ action: 'cancelled', at: cancelledAt, actor: actorId(req), note: input.note });
  await followUp.save();
  await ActivityLog.create({ actor: req.auth!.sub, action: 'followUp.cancelled', entityType: 'FollowUp', entityId: followUp.id });
  res.json({ success: true, data: publicFollowUp(followUp) });
}
