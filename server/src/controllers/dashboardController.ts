import type { Request, Response } from 'express';
import { Customer } from '../models/Customer.js';
import { FollowUp } from '../models/FollowUp.js';
import { Lead } from '../models/Lead.js';
import { Project } from '../models/Project.js';
import { Task } from '../models/Task.js';
import { Quotation } from '../models/Quotation.js';

export async function getDashboard(_req: Request, res: Response): Promise<void> {
  const now = new Date();
  const nairobiNowParts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const [monthYear, monthNumber] = nairobiNowParts.split('-').map(Number);
  const startOfMonth = new Date(Date.UTC(monthYear!, monthNumber! - 1, 1, -3, 0, 0));

  const nairobiToday = nairobiNowParts;
  const [year, month, day] = nairobiToday.split('-').map(Number);
  const todayStart = new Date(Date.UTC(year!, month! - 1, day!, -3, 0, 0));
  const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

  const [totalCustomers, activeCustomers, newCustomersThisMonth] = await Promise.all([
    Customer.countDocuments(),
    Customer.countDocuments({ status: 'Active' }),
    Customer.countDocuments({ createdAt: { $gte: startOfMonth } }),
  ]);

  const [
    totalLeads, activeLeads, wonLeads, lostLeads, leadsBySource, leadsByStage,
    estimatedPipelineValue, overdueFollowUps, dueTodayFollowUps, upcomingFollowUps,
    completedFollowUps, recentLeads, monthlyLeads,
    activeProjects, completedProjects, pendingTasks, wonQuotationValue,
  ] = await Promise.all([
    Lead.countDocuments(),
    Lead.countDocuments({ status: { $nin: ['Won', 'Lost'] } }),
    Lead.countDocuments({ status: 'Won' }),
    Lead.countDocuments({ status: 'Lost' }),
    Lead.aggregate<{ _id: string; count: number }>([{ $group: { _id: '$source', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Lead.aggregate<{ _id: string; count: number }>([{ $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Lead.aggregate<{ _id: null; value: number }>([{ $match: { status: { $nin: ['Won', 'Lost'] }, estimatedBudgetKes: { $gte: 0 } } }, { $group: { _id: null, value: { $sum: '$estimatedBudgetKes' } } }]),
    FollowUp.countDocuments({ status: 'Pending', dueAt: { $lt: todayStart } }),
    FollowUp.countDocuments({ status: 'Pending', dueAt: { $gte: todayStart, $lt: tomorrowStart } }),
    FollowUp.countDocuments({ status: 'Pending', dueAt: { $gte: tomorrowStart } }),
    FollowUp.countDocuments({ status: 'Completed' }),
    Lead.find().sort({ createdAt: -1 }).limit(5),
    Lead.countDocuments({ createdAt: { $gte: startOfMonth } }),
    Project.countDocuments({ archived: false, status: { $in: ['Planning', 'Not Started', 'In Progress', 'On Hold', 'Review'] } }),
    Project.countDocuments({ archived: false, status: 'Completed' }),
    Task.countDocuments({ status: { $nin: ['Completed', 'Cancelled'] } }),
    Quotation.aggregate<{ _id: null; value: number }>([{ $match: { status: 'Accepted' } }, { $group: { _id: null, value: { $sum: '$total' } } }]),
  ]);

  res.json({
    success: true,
    data: {
      totalCustomers,
      activeCustomers,
      newCustomersThisMonth,
      recentCustomers: await Customer.find().sort({ createdAt: -1 }).limit(5),
      totalLeads,
      activeLeads,
      wonLeads,
      lostLeads,
      leadConversionRate: totalLeads === 0 ? 0 : Number(((wonLeads / totalLeads) * 100).toFixed(1)),
      estimatedPipelineValue: estimatedPipelineValue[0]?.value ?? 0,
      leadsBySource,
      leadsByStage,
      overdueFollowUps,
      dueTodayFollowUps,
      upcomingFollowUps,
      completedFollowUps,
      monthlyLeads,
      monthlyCustomers: newCustomersThisMonth,
      activeProjects,
      completedProjects,
      pendingTasks,
      wonQuotationValue: wonQuotationValue[0]?.value ?? 0,
      recentLeads,
    },
  });
}
