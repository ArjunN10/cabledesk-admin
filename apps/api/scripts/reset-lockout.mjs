// One-off: reset all user lockout states
import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true';
const client = new MongoClient(uri);

try {
  await client.connect();
  const db = client.db('cabledesk');
  const result = await db.collection('users').updateMany(
    {},
    { $set: { failedLoginCount: 0 }, $unset: { lockUntil: '' } }
  );
  console.log(`✅ Lockout reset for ${result.modifiedCount} user(s).`);
} finally {
  await client.close();
}

