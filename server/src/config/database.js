import mongoose from 'mongoose';
import { env } from './env.js';

export async function connectDatabase() {
  if (!env.mongoUri) throw new Error('MONGODB_URI is required to start the server.');
  await mongoose.connect(env.mongoUri);
}

export function getDatabaseStatus() {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}

export function disconnectDatabase() {
  return mongoose.disconnect();
}
