import type { Request, Response } from 'express';
import { Customer } from '../models/Customer.js';

export async function getDashboard(_req: Request, res: Response): Promise<void> {
  const startOfMonth = new Date();
  startOfMonth.setUTCDate(1);
  startOfMonth.setUTCHours(0, 0, 0, 0);

  const [totalCustomers, activeCustomers, newCustomersThisMonth] = await Promise.all([
    Customer.countDocuments(),
    Customer.countDocuments({ status: 'Active' }),
    Customer.countDocuments({ createdAt: { $gte: startOfMonth } }),
  ]);

  res.json({
    success: true,
    data: {
      totalCustomers,
      activeCustomers,
      newCustomersThisMonth,
      recentCustomers: await Customer.find().sort({ createdAt: -1 }).limit(5),
    },
  });
}
