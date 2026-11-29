import mongoose from 'mongoose';
import { logger } from './logger.js';

let isConnected = false;

export async function connectDb(uri: string): Promise<void> {
  if (isConnected) {
    logger.debug('MongoDB already connected');
    return;
  }

  mongoose.connection.on('connected', () => {
    logger.info({ msg: 'MongoDB connected', uri: uri.replace(/\/\/.*@/, '//***@') });
    isConnected = true;
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
    isConnected = false;
  });

  mongoose.connection.on('error', (err) => {
    logger.error({ err, msg: 'MongoDB connection error' });
    isConnected = false;
  });

  await mongoose.connect(uri, {
    maxPoolSize: 50,
    minPoolSize: 5,
    serverSelectionTimeoutMS: 15000,
    socketTimeoutMS: 45000,
    connectTimeoutMS: 15000,
    family: 4, // Force IPv4 to prevent IPv6 (::1) ECONNREFUSED issues on cloud clusters
  });
}

export async function disconnectDb(): Promise<void> {
  if (!isConnected) return;
  await mongoose.disconnect();
  isConnected = false;
  logger.info('MongoDB disconnected gracefully');
}

export function getDbReadyState(): number {
  return mongoose.connection.readyState;
}
