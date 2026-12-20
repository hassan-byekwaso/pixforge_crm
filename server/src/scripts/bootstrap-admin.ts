import { z } from 'zod';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { User } from '../models/User.js';

const bootstrapSchema = z.object({
  ADMIN_BOOTSTRAP_NAME: z.string().trim().min(2).max(120),
  ADMIN_BOOTSTRAP_EMAIL: z.string().email().trim().toLowerCase(),
  ADMIN_BOOTSTRAP_PASSWORD: z.string().min(12).max(128),
});

async function bootstrap(): Promise<void> {
  const input = bootstrapSchema.parse(process.env);
  await connectDatabase();

  const existing = await User.findOne({ role: 'administrator' });
  if (existing) {
    throw new Error('An administrator already exists. Refuse to replace it during bootstrap.');
  }

  await User.create({
    name: input.ADMIN_BOOTSTRAP_NAME,
    email: input.ADMIN_BOOTSTRAP_EMAIL,
    passwordHash: await User.hashPassword(input.ADMIN_BOOTSTRAP_PASSWORD),
    role: 'administrator',
    isActive: true,
  });

  console.log(`Administrator provisioned for ${input.ADMIN_BOOTSTRAP_EMAIL}. Remove bootstrap variables and restart any environment with credentials.`);
}

bootstrap()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Administrator provisioning failed');
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
