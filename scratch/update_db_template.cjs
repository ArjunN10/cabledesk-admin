const mongoose = require('./apps/api/node_modules/mongoose');

async function update() {
  await mongoose.connect('mongodb://localhost:27017/cabledesk?replicaSet=rs0');
  const db = mongoose.connection.db;
  const res = await db.collection('settings').updateOne(
    {},
    {
      $set: {
        'reminderTemplates.whatsapp':
          'Dear {clientName} (ID: {clientCode}), your pending balance of {amount} for {service} ({provider}, STB MAC: {macId}) is overdue. Due date: {dueDate}. Please clear your balance. Thank you!',
      },
    }
  );
  console.log('MongoDB settings update result:', res);
  const s = await db.collection('settings').findOne({});
  console.log('Updated template in DB:', s.reminderTemplates.whatsapp);
  await mongoose.disconnect();
}

update().catch(console.error);
