import { connectDb, disconnectDb } from '../config/db.js';
import { env } from '../config/env.js';
import { UserModel } from '../modules/users/user.model.js';
import { ServiceModel } from '../modules/services/service.model.js';
import { ProviderModel } from '../modules/providers/provider.model.js';
import { PlanModel } from '../modules/plans/plan.model.js';
import { SettingModel } from '../modules/settings/setting.model.js';
import { CounterModel } from '../modules/counters/counter.model.js';
import { ClientModel } from '../modules/clients/client.model.js';
import { MonthlyDueModel } from '../modules/dues/due.model.js';
import { PaymentModel } from '../modules/payments/payment.model.js';
import { LedgerEntryModel } from '../modules/ledger/ledger.model.js';
import { hashPassword } from '../core/security/password.js';
import {
  UserRole,
  UserStatus,
  ServiceType,
  ClientStatus,
  MonthlyDueStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentSource,
  LedgerEntryType,
  BillingCycle,
} from '@cabledesk/shared';
import { logger } from '../config/logger.js';

const CLIENT_NAMES = [
  'Aarav Sharma', 'Aditi Verma', 'Amitabh Sengupta', 'Ananya Iyer', 'Arjun Kapoor',
  'Deepak Chawla', 'Divya Nair', 'Gaurav Kulkarni', 'Harish Menon', 'Ishaan Malhotra',
  'Kavita Pillai', 'Manoj Deshmukh', 'Meera Bhatt', 'Naveen Reddy', 'Neha Saxena',
  'Pooja Hegde', 'Pradeep Joshi', 'Priya Nambiar', 'Rahul Banerjee', 'Rakesh Mehta',
  'Ritu Choudhury', 'Rohan Das', 'Rohit Aggarwal', 'Sanjay Rathore', 'Shreya Ghoshal',
  'Siddharth Roy', 'Sneha Mukhopadhyay', 'Suresh Raina', 'Swati Varma', 'Tanvi Singhania',
  'Tarun Khanna', 'Umesh Yadav', 'Varun Dhawan', 'Vidya Balan', 'Vikramaditya Rao',
  'Vinay Pathak', 'Vivek Oberoi', 'Yashvardhan Raizada', 'Zara Sheikh', 'Zubair Khan',
];

export async function seedDatabase(): Promise<void> {
  logger.info({ msg: 'Starting full database seed...' });

  // 1. Settings
  await SettingModel.findOneAndUpdate(
    {},
    {
      appName: 'CableDesk CRM',
      receiptPrefix: 'REC-',
      receiptPadding: 6,
      defaultGracePeriodDays: 5,
      autoSuspendAfterDays: 15,
      enableSmsReminders: false,
      enableWhatsAppReminders: true,
      enableEmailReminders: true,
      smtpConfigured: false,
      driveBackupEnabled: false,
    },
    { upsert: true, new: true }
  );
  logger.info({ msg: 'System settings initialized' });

  // 2. Counters
  await CounterModel.findByIdAndUpdate(
    'clientCode',
    { $set: { seq: 5000 } },
    { upsert: true }
  );
  await CounterModel.findByIdAndUpdate(
    'receipt',
    { $set: { seq: 5000 } },
    { upsert: true }
  );
  await CounterModel.findByIdAndUpdate(
    'receiptNo',
    { $set: { seq: 5000 } },
    { upsert: true }
  );

  // 3. Roles / Users
  const superAdminPasswordHash = await hashPassword('Admin@CableDesk123!');
  const adminPasswordHash = await hashPassword('Operator@12345');
  const agentPasswordHash = await hashPassword('Agent@12345');

  const superAdmin = await UserModel.findOneAndUpdate(
    { email: 'admin@cabledesk.com' },
    {
      name: 'Super Admin',
      email: 'admin@cabledesk.com',
      phone: '+919876543210',
      passwordHash: superAdminPasswordHash,
      role: UserRole.SUPER_ADMIN,
      status: UserStatus.ACTIVE,
      permissionOverrides: { grant: [], revoke: [] },
      emailVerified: true,
      twoFactor: { enabled: false, recoveryHashes: [] },
      tokenVersion: 0,
      failedLoginCount: 0,
    },
    { upsert: true, new: true }
  );

  await UserModel.findOneAndUpdate(
    { email: 'operator@cabledesk.com' },
    {
      name: 'Operations Manager',
      email: 'operator@cabledesk.com',
      phone: '+919876543211',
      passwordHash: adminPasswordHash,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      permissionOverrides: { grant: [], revoke: [] },
      emailVerified: true,
      twoFactor: { enabled: false, recoveryHashes: [] },
      tokenVersion: 0,
      failedLoginCount: 0,
    },
    { upsert: true, new: true }
  );

  const fieldAgent = await UserModel.findOneAndUpdate(
    { email: 'agent@cabledesk.com' },
    {
      name: 'Ramesh Field Agent',
      email: 'agent@cabledesk.com',
      phone: '+919876543212',
      passwordHash: agentPasswordHash,
      role: UserRole.COLLECTION_AGENT,
      status: UserStatus.ACTIVE,
      permissionOverrides: { grant: [], revoke: [] },
      emailVerified: true,
      twoFactor: { enabled: false, recoveryHashes: [] },
      tokenVersion: 0,
      failedLoginCount: 0,
    },
    { upsert: true, new: true }
  );
  logger.info({ msg: 'Default users seeded (Super Admin, Operator, Agent)' });

  // 4. Services
  await ServiceModel.findOneAndUpdate(
    { type: ServiceType.CABLE_TV },
    { name: 'Digital Cable TV', type: ServiceType.CABLE_TV, description: 'DVB-C & IPTV Cable Broadcast', isActive: true },
    { upsert: true, new: true }
  );
  await ServiceModel.findOneAndUpdate(
    { type: ServiceType.INTERNET },
    { name: 'Fiber Broadband', type: ServiceType.INTERNET, description: 'FTTH High-Speed Broadband', isActive: true },
    { upsert: true, new: true }
  );
  // Clean up any legacy combo services
  await ServiceModel.deleteMany({ type: ServiceType.BOTH_BUNDLE });

  // 6. Providers
  const provAirtel = await ProviderModel.findOneAndUpdate(
    { name: 'Airtel Digital TV' },
    { name: 'Airtel Digital TV', serviceType: ServiceType.CABLE_TV, contact: '+91800100100', isActive: true },
    { upsert: true, new: true }
  );
  const provHathway = await ProviderModel.findOneAndUpdate(
    { name: 'Hathway Cable & Datacom' },
    { name: 'Hathway Cable & Datacom', serviceType: ServiceType.CABLE_TV, contact: '+91800100200', isActive: true },
    { upsert: true, new: true }
  );
  const provGtpl = await ProviderModel.findOneAndUpdate(
    { name: 'GTPL Broadband' },
    { name: 'GTPL Broadband', serviceType: ServiceType.INTERNET, contact: '+91800100300', isActive: true },
    { upsert: true, new: true }
  );

  // 7. Plans
  const planCableStd = await PlanModel.findOneAndUpdate(
    { name: 'Standard Cable 150 Channels' },
    {
      name: 'Standard Cable 150 Channels',
      serviceType: ServiceType.CABLE_TV,
      providerId: provHathway._id,
      amountMinor: 35000, // 350.00
      billingCycle: BillingCycle.MONTHLY,
      isActive: true,
    },
    { upsert: true, new: true }
  );

  const planFiber100 = await PlanModel.findOneAndUpdate(
    { name: 'Fiber 100 Mbps Unlimited' },
    {
      name: 'Fiber 100 Mbps Unlimited',
      serviceType: ServiceType.INTERNET,
      providerId: provGtpl._id,
      amountMinor: 79900, // 799.00
      billingCycle: BillingCycle.MONTHLY,
      isActive: true,
    },
    { upsert: true, new: true }
  );

  const planCableHD = await PlanModel.findOneAndUpdate(
    { name: 'Airtel HD Mega Pack' },
    {
      name: 'Airtel HD Mega Pack',
      serviceType: ServiceType.CABLE_TV,
      providerId: provAirtel._id,
      amountMinor: 55000, // 550.00
      billingCycle: BillingCycle.MONTHLY,
      isActive: true,
    },
    { upsert: true, new: true }
  );
  const plans = [planCableStd, planFiber100, planCableHD];

  // 8. 40 Clients
  logger.info({ msg: 'Seeding 40 realistic clients...' });
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth() + 1;

  for (let i = 0; i < CLIENT_NAMES.length; i++) {
    const name = CLIENT_NAMES[i];
    const plan = plans[i % plans.length];
    if (!name || !plan) continue;

    const codeSeq = (1001 + i).toString().padStart(4, '0');
    const clientCode = `CBL-${codeSeq}`;
    const phone = `+9198${(70000000 + i).toString().slice(0, 8)}`;

    const existingClient = await ClientModel.findOne({ clientCode });
    if (existingClient) {
      continue;
    }

    const isPaidUp = i % 3 === 0;
    const isPartial = i % 3 === 1;

    const outstandingBalanceMinor = isPaidUp
      ? 0
      : isPartial
        ? Math.floor(plan.amountMinor / 2)
        : plan.amountMinor;

    const client = await ClientModel.create({
      clientCode,
      name,
      address: `Flat ${101 + (i % 20)}, Tower ${(i % 4) + 1}, Main Avenue`,
      phone,
      whatsapp: phone,
      email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`,
      subscriptions: [
        {
          serviceType: plan.serviceType,
          providerId: plan.providerId,
          planId: plan._id,
          planAmountSnapshotMinor: plan.amountMinor,
          boxNumber: `BOX-${10000 + i}`,
          startedAt: new Date(currentYear, currentMonth - 2, 1),
          isActive: true,
        },
      ],
      monthlyAmountMinor: plan.amountMinor,
      assignedAgentId: fieldAgent._id,
      activationDate: new Date(currentYear, currentMonth - 2, 1),
      billingStartMonth: { year: currentYear, month: currentMonth - 1 },
      status: ClientStatus.ACTIVE,
      remarks: [
        {
          text: 'Client onboarding completed successfully.',
          createdBy: superAdmin._id,
          createdAt: new Date(),
        },
      ],
      walletBalanceMinor: isPaidUp ? 10000 : 0, // 100.00 advance if paid up
      outstandingBalanceMinor,
      notes: 'Active client account',
    });

    // Create Due for Current Month
    const due = await MonthlyDueModel.create({
      clientId: client._id,
      year: currentYear,
      month: currentMonth,
      billedAmountMinor: plan.amountMinor,
      paidAmountMinor: isPaidUp ? plan.amountMinor : isPartial ? Math.floor(plan.amountMinor / 2) : 0,
      waivedAmountMinor: 0,
      status: isPaidUp
        ? MonthlyDueStatus.PAID
        : isPartial
          ? MonthlyDueStatus.PARTIAL
          : MonthlyDueStatus.UNPAID,
      dueDate: new Date(currentYear, currentMonth - 1, 5),
      planSnapshot: [
        {
          serviceType: plan.serviceType,
          providerId: plan.providerId,
          planId: plan._id,
          planName: plan.name,
          amountMinor: plan.amountMinor,
        },
      ],
    });

    // Create Initial Charge Ledger Entry (Debit)
    await LedgerEntryModel.create({
      clientId: client._id,
      entryType: LedgerEntryType.CHARGE,
      debitMinor: plan.amountMinor,
      creditMinor: 0,
      refMonthlyDueId: due._id,
      description: `Monthly subscription charge for ${currentMonth}/${currentYear}`,
      createdBy: superAdmin._id,
      occurredAt: new Date(currentYear, currentMonth - 1, 1),
    });

    // If payment exists (paid or partial), create Payment record and Ledger Entry (Credit)
    if (isPaidUp || isPartial) {
      const paidMinor = isPaidUp ? plan.amountMinor : Math.floor(plan.amountMinor / 2);
      const receiptNo = `REC-${(1001 + i).toString().padStart(6, '0')}`;

      const payment = await PaymentModel.create({
        receiptNo,
        clientId: client._id,
        agentId: fieldAgent._id,
        amountReceivedMinor: paidMinor,
        method: i % 2 === 0 ? PaymentMethod.CASH : PaymentMethod.UPI,
        status: PaymentStatus.POSTED,
        collectedAt: new Date(currentYear, currentMonth - 1, 3),
        source: PaymentSource.MOBILE,
        targetMonth: { year: currentYear, month: currentMonth },
        idempotencyKey: `seed-pay-${client._id.toString()}-${currentYear}-${currentMonth}`,
        walletCreditedMinor: 0,
        walletUsedMinor: 0,
        allocations: [
          {
            monthlyDueId: due._id,
            amountMinor: paidMinor,
            year: currentYear,
            month: currentMonth,
          },
        ],
        remarks: 'Collected via Mobile Field Agent Portal',
      });

      await LedgerEntryModel.create({
        clientId: client._id,
        entryType: LedgerEntryType.PAYMENT,
        debitMinor: 0,
        creditMinor: paidMinor,
        refPaymentId: payment._id,
        description: `Payment collected via ${payment.method} (Receipt: ${receiptNo})`,
        createdBy: fieldAgent._id,
        occurredAt: new Date(currentYear, currentMonth - 1, 3),
      });
    }

    // If client was seeded with an initial advance in wallet, record the corresponding credit ledger entry
    if (client.walletBalanceMinor > 0) {
      await LedgerEntryModel.create({
        clientId: client._id,
        entryType: LedgerEntryType.WALLET_IN,
        debitMinor: 0,
        creditMinor: client.walletBalanceMinor,
        description: 'Initial onboarding wallet balance deposit',
        createdBy: superAdmin._id,
        occurredAt: new Date(currentYear, currentMonth - 2, 1),
      });
    }
  }

  logger.info({
    msg: 'Database seeding completed successfully!',
    seeded: {
      users: 3,
      services: 3,
      providers: 3,
      plans: plans.length,
      clients: CLIENT_NAMES.length,
    },
  });
}

async function run(): Promise<void> {
  try {
    await connectDb(env.MONGODB_URI);
    await seedDatabase();
  } catch (err) {
    logger.error({ err, msg: 'Error seeding database' });
    process.exit(1);
  } finally {
    await disconnectDb();
  }
}

void run();
