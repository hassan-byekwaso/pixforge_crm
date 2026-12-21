import {z} from 'zod';
import {TASK_PRIORITIES,TASK_STATUSES} from '../models/Task.js';
const id=z.string().regex(/^[a-f\d]{24}$/i,'Invalid ID');
export const createTaskSchema=z.object({title:z.string().trim().min(1).max(160),description:z.string().trim().max(5000).optional(),customer:id.optional(),lead:id.optional(),project:id.optional(),assignedPerson:id.optional(),priority:z.enum(TASK_PRIORITIES).default('Medium'),status:z.enum(TASK_STATUSES).default('To Do'),dueAt:z.coerce.date().optional(),notes:z.string().trim().max(5000).optional()});
export const updateTaskSchema=createTaskSchema.partial();
export const taskQuerySchema=z.object({search:z.string().trim().max(200).optional(),status:z.enum(TASK_STATUSES).optional(),priority:z.enum(TASK_PRIORITIES).optional(),assignedPerson:id.optional(),effectiveStatus:z.enum(['Overdue','Today','Upcoming']).optional(),overdue:z.enum(['true','false']).optional(),page:z.coerce.number().int().positive().default(1),limit:z.coerce.number().int().positive().max(100).default(20),sortBy:z.enum(['dueAt','createdAt','updatedAt']).default('dueAt'),sortOrder:z.enum(['asc','desc']).default('asc')});
