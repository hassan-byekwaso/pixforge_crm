import type { Request, Response } from 'express';
import { BusinessSettings } from '../models/BusinessSettings.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { businessSettingsSchema } from '../validators/settings.js';

export async function getSettings(_req: Request, res: Response): Promise<void> {
  const settings = await BusinessSettings.findOneAndUpdate(
    { key: 'primary' },
    { $setOnInsert: { key: 'primary' } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );
  res.json({ success: true, data: settings });
}

export async function updateSettings(req: Request, res: Response): Promise<void> {
  const input = businessSettingsSchema.parse(req.body);
  const settings = await BusinessSettings.findOneAndUpdate({ key: 'primary' }, input, { returnDocument: 'after', upsert: true, runValidators: true });
  await ActivityLog.create({ actor: req.auth!.sub, action: 'settings.updated', entityType: 'BusinessSettings' });
  res.json({ success: true, data: settings });
}
