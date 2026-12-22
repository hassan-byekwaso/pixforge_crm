import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Job } from '../models/Job.js';
import { migrateJobLeaseIndex, matchesConfirmedCluster } from '../services/jobLeaseIndexMigration.js';

function optionValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function migrate(): Promise<void> {
  const mongoUri = env.MONGODB_URI;
  const confirmedClusterHost = optionValue('--confirm-cluster-host');
  if (!mongoUri || !confirmedClusterHost || !matchesConfirmedCluster(mongoUri, confirmedClusterHost)) {
    throw new Error('Provide an independently verified matching cluster host before connecting.');
  }

  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);
  await connectDatabase();
  const result = await migrateJobLeaseIndex({
    collection: Job.collection,
    databaseName: mongoose.connection.name,
    mongoUri,
    confirmedClusterHost,
    dryRun: process.argv.includes('--dry-run'),
  });
  console.log(`job-index-migration=${result} database=pixforge_crm`);
}

migrate()
  .catch(() => {
    console.error('Job lease index migration stopped safely.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });