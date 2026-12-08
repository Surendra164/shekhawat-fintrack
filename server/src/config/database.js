import mongoose from 'mongoose';
import { env } from './env.js';

let connectionPromise;

export async function connectDatabase() {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (mongoose.connection.readyState === 2 && connectionPromise) return connectionPromise;
  // A resolved promise from a prior connection must not mask a later disconnect.
  connectionPromise = undefined;
  if (!env.mongoUri) throw new Error('MONGODB_URI is required to start the server.');

  const pendingConnection = mongoose.connect(env.mongoUri)
    .then(() => mongoose.connection)
    .catch((error) => {
      if (connectionPromise === pendingConnection) connectionPromise = undefined;
      throw error;
    });
  connectionPromise = pendingConnection;
  return pendingConnection;
}

export function getDatabaseStatus() {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}

export function disconnectDatabase() {
  connectionPromise = undefined;
  return mongoose.disconnect();
}
