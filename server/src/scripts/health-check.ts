import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../config/database.js';

async function check(): Promise<void> {
  await connectDatabase();
  console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  await disconnectDatabase();
}

check().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'MongoDB connection failed');
  process.exit(1);
});
