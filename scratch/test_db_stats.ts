import mongoose from 'mongoose';
import { env } from '../apps/api/src/config/env.js';

async function main() {
  await mongoose.connect(env.MONGODB_URI);
  if (!mongoose.connection.db) {
    throw new Error('No DB connection');
  }

  const stats = await mongoose.connection.db.stats();
  console.log('STATS RESULT:', JSON.stringify(stats, null, 2));

  // Also check collections
  const collections = await mongoose.connection.db.listCollections().toArray();
  console.log('COLLECTIONS COUNT:', collections.length);

  await mongoose.disconnect();
}

main().catch(console.error);

