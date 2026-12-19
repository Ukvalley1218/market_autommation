import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDatabase(uri = env.MONGODB_URI) {
  // Log the host only: the address carries the database password.
  console.log(`Connecting to MongoDB at ${uri.replace(/^(\w+:\/\/)[^@/]*@/, '$1***@')}`);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15_000 });
  // Unique indexes carry correctness (one email per user, one token per hash), so wait for them.
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
}

export const disconnectDatabase = () => mongoose.disconnect();
export const databaseReady = () => mongoose.connection.readyState === 1;
