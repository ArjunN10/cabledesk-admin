import mongoose, { Types } from 'mongoose';
import { ClientModel, type ClientDocument } from './client.model.js';
import { ClientRepository } from './client.repository.js';
import { ProviderModel } from '../providers/provider.model.js';
import { PlanModel } from '../plans/plan.model.js';
import { UserModel } from '../users/user.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import { LedgerEntryModel } from '../ledger/ledger.model.js';
import { WalletTransactionModel } from '../wallet/wallet.model.js';
import { getNextSequence, formatClientCode, formatReceiptNo } from '../counters/counter.model.js';
import { billingService } from '../billing/billing.service.js';
import { paymentService } from '../payments/payment.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { AppError } from '../../core/errors/app-error.js';
import { createAuditLog } from '../audit/audit.service.js';
import {
  assertMinorUnit,
  add,
  sub,
  format,
  calculateAllocation,
  determineDueStatus,
  ClientStatus,
  SuspensionType,
  PaymentSource,
  PaymentMethod,
  PaymentStatus,
  WalletTransactionType,
  LedgerEntryType,
  UserStatus,
  MonthlyDueStatus,
  UserRole,
  CollectionType,
} from '@cabledesk/shared';
import type {
  CreateClientInput,
  UpdateClientInput,
  SuspendClientInput,
  ClientListFilters,
  Client360View,
  MonthGridItem,
  ISubscription,
} from './client.types.js';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export class ClientService {
  constructor(private readonly clientRepo: ClientRepository) {}

  /**
   * Multi-step client onboarding inside a MongoDB transaction.
   */
  async createClient(
    input: CreateClientInput,
    actorId: Types.ObjectId,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<ClientDocument> {
    const session = await mongoose.startSession();
    session.startTransaction();

    let createdClient: ClientDocument;

    try {
      // 1. Determine collection type and verify Assigned Agent if applicable
      const collectionType = input.collectionType || CollectionType.AGENT;
      let assignedAgentId: Types.ObjectId | undefined = undefined;

      // Online collection clients are managed directly and have no field collection agent
      if (collectionType === CollectionType.AGENT && input.assignedAgentId) {
        const agent = await UserModel.findById(input.assignedAgentId).session(session);
        if (!agent || agent.status !== UserStatus.ACTIVE) {
          throw new AppError(400, 'INVALID_AGENT', 'Assigned agent does not exist or is inactive');
        }
        assignedAgentId = new Types.ObjectId(input.assignedAgentId);
      }

      // 3. Process Subscriptions & Snapshots
      if (!input.subscriptions || input.subscriptions.length === 0) {
        throw new AppError(400, 'EMPTY_SUBSCRIPTIONS', 'At least one subscription is required');
      }

      let totalMonthlyAmountMinor = 0;
      const processedSubscriptions = [];

      for (const subInput of input.subscriptions) {
        const provider = await ProviderModel.findById(subInput.providerId).session(session);
        if (!provider || !provider.isActive) {
          throw new AppError(
            400,
            'INVALID_PROVIDER',
            `Provider ${subInput.providerId} does not exist or is inactive`
          );
        }

        let subAmountMinor = 0;
        let planObjectId: Types.ObjectId | undefined = undefined;

        if (subInput.planId) {
          const plan = await PlanModel.findById(subInput.planId).session(session);
          if (plan && plan.isActive) {
            planObjectId = plan._id;
            subAmountMinor = plan.amountMinor;
          }
        }

        // Manual amount override or primary input
        if (subInput.amountMinor !== undefined && subInput.amountMinor >= 0) {
          subAmountMinor = subInput.amountMinor;
        } else if (input.monthlyAmountMinor !== undefined && input.monthlyAmountMinor >= 0) {
          subAmountMinor = input.monthlyAmountMinor;
        }

        assertMinorUnit(subAmountMinor, `subscription amount`);
        totalMonthlyAmountMinor = add(totalMonthlyAmountMinor, subAmountMinor);

        processedSubscriptions.push({
          serviceType: subInput.serviceType,
          providerId: new Types.ObjectId(subInput.providerId),
          planId: planObjectId,
          planName: subInput.planName || undefined,
          planAmountSnapshotMinor: subAmountMinor,
          boxNumber: subInput.boxNumber || undefined,
          macId: (subInput.macId || input.macId) || undefined,
          additionalProviderIds: ((subInput.additionalProviderIds || input.additionalProviderIds || []) as string[]).map(
            (id: string) => new Types.ObjectId(id)
          ),
          startedAt: subInput.startedAt || new Date(),
          isActive: true,
        });
      }

      if (totalMonthlyAmountMinor === 0 && input.monthlyAmountMinor && input.monthlyAmountMinor > 0) {
        totalMonthlyAmountMinor = input.monthlyAmountMinor;
      }

      // 4. Generate sequential client code atomically (CL-xxxxxx)
      const seq = await getNextSequence('clientCode', session);
      const clientCode = formatClientCode(seq);

      // 5. Determine activationDate and billingStartMonth
      const activationDate = input.activationDate ? new Date(input.activationDate) : new Date();
      const billingStartMonth = input.billingStartMonth || {
        year: activationDate.getFullYear(),
        month: activationDate.getMonth() + 1,
      };

      // 6. Create client document
      const [client] = await ClientModel.create(
        [
          {
            clientCode,
            name: input.name.trim(),
            address: input.address.trim(),
            phone: input.phone.trim(),
            whatsapp: input.whatsapp?.trim() || input.phone.trim(),
            email: input.email?.trim() || undefined,
            macId: input.macId?.trim() || undefined,
            additionalProviderIds: ((input.additionalProviderIds || []) as string[]).map((id: string) => new Types.ObjectId(id)),
            collectionType,
            assignedAgentId,
            subscriptions: processedSubscriptions,
            monthlyAmountMinor: totalMonthlyAmountMinor,
            activationDate,
            billingStartMonth,
            status: ClientStatus.ACTIVE,
            walletBalanceMinor: 0,
            outstandingBalanceMinor: 0,
            notes: input.notes?.trim() || undefined,
            remarks: [],
          },
        ],
        { session }
      );

      if (!client) {
        throw new AppError(500, 'CREATION_FAILED', 'Failed to create client');
      }

      // 7. Generate initial due(s) up to the current month
      const now = new Date();
      await billingService.ensureDuesUpTo(
        client,
        now.getFullYear(),
        now.getMonth() + 1,
        actorId,
        session
      );

      // 8. If initial direct wallet top-up provided
      if (input.initialWalletTopupMinor && input.initialWalletTopupMinor > 0) {
        assertMinorUnit(input.initialWalletTopupMinor, 'initialWalletTopupMinor');
        client.walletBalanceMinor = add(client.walletBalanceMinor, input.initialWalletTopupMinor);
        await client.save({ session });

        const [walletTx] = await WalletTransactionModel.create(
          [
            {
              clientId: client._id,
              type: WalletTransactionType.CREDIT_TOPUP,
              amountMinor: input.initialWalletTopupMinor,
              direction: 'IN',
              balanceAfterMinor: client.walletBalanceMinor,
              note: 'Initial wallet top-up during client registration',
              createdBy: actorId,
            },
          ],
          { session }
        );

        await LedgerEntryModel.create(
          [
            {
              clientId: client._id,
              entryType: LedgerEntryType.WALLET_IN,
              debitMinor: 0,
              creditMinor: input.initialWalletTopupMinor,
              refWalletTxId: walletTx?._id,
              description: 'Initial wallet top-up',
              occurredAt: new Date(),
              createdBy: actorId,
            },
          ],
          { session }
        );
      }

      await session.commitTransaction();
      createdClient = client;
    } catch (err) {
      await session.abortTransaction();
      throw err;
    } finally {
      await session.endSession();
    }

    // 9. If initial payment provided, collect it via payment service
    if (input.initialPaymentMinor && input.initialPaymentMinor > 0) {
      assertMinorUnit(input.initialPaymentMinor, 'initialPaymentMinor');
      const now = new Date();
      await paymentService.collectPayment(
        {
          clientId: createdClient._id.toString(),
          amountReceivedMinor: input.initialPaymentMinor,
          method: input.initialPaymentMethod || PaymentMethod.CASH,
          targetMonth: {
            year: now.getFullYear(),
            month: now.getMonth() + 1,
          },
          remarks: input.initialPaymentNote || 'Initial collection upon onboarding',
          idempotencyKey: `onboarding-${createdClient._id.toString()}-${Date.now()}`,
          source: PaymentSource.CLIENT_CREATION,
        },
        actorId.toString()
      );
    }

    // 10. Audit log
    await createAuditLog({
      actorId,
      action: 'CLIENT_CREATED',
      entity: 'Client',
      entityId: createdClient._id.toString(),
      after: {
        clientCode: createdClient.clientCode,
        name: createdClient.name,
        monthlyAmountMinor: createdClient.monthlyAmountMinor,
        initialPaymentMinor: input.initialPaymentMinor || 0,
        initialWalletTopupMinor: input.initialWalletTopupMinor || 0,
      },
      ip: reqMeta?.ip,
      userAgent: reqMeta?.userAgent,
    });

    const fullClient = await this.clientRepo.findByIdWithDetails(createdClient._id);
    return fullClient || createdClient;
  }

  /**
   * Retrieves single client by ID.
   */
  async getClientById(id: string): Promise<ClientDocument> {
    const client = await this.clientRepo.findByIdWithDetails(id);
    if (!client) {
      throw new AppError(404, 'NOT_FOUND', 'Client not found');
    }
    return client;
  }

  /**
   * Returns list of clients with search, filter, pagination, and agent scoping.
   */
  async listClients(filters: ClientListFilters) {
    return this.clientRepo.find(filters);
  }

  /**
   * Complete 360-degree client view including 12-month calendar grid.
   */
  async getClient360(id: string, targetYear?: number): Promise<Client360View> {
    const client = await this.clientRepo.findByIdWithDetails(id);
    if (!client) {
      throw new AppError(404, 'NOT_FOUND', 'Client not found');
    }

    const year = targetYear || new Date().getFullYear();
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1;

    // Fetch all monthly dues for this client in the requested year
    const dues = await MonthlyDueModel.find({
      clientId: client._id,
      year,
    }).sort({ month: 1 });

    const dueMap = new Map<number, (typeof dues)[0]>();
    dues.forEach((d) => dueMap.set(d.month, d));

    // Fetch confirmed payments for this client to correlate collection dates & wallet offsets with cycles
    const clientPayments = await PaymentModel.find({
      clientId: client._id,
      status: PaymentStatus.POSTED,
    })
      .sort({ collectedAt: -1 })
      .populate('agentId', 'name')
      .lean();

    const activationDate = client.activationDate
      ? new Date(client.activationDate)
      : new Date(client.createdAt || Date.now());
    const startYear =
      client.billingStartMonth?.year || activationDate.getFullYear();
    const startMonth =
      client.billingStartMonth?.month || (activationDate.getMonth() + 1);

    const months: MonthGridItem[] = [];
    let totalBilledMinor = 0;
    let totalPaidMinor = 0;
    let totalWaivedMinor = 0;
    let totalOutstandingMinor = 0;
    let activeMonthsCount = 0;
    let settledMonthsCount = 0;
    let pendingMonthsCount = 0;
    let preActiveMonthsCount = 0;
    let upcomingMonthsCount = 0;

    for (let m = 1; m <= 12; m++) {
      const monthName = MONTH_NAMES[m - 1] || `Month ${m}`;
      const due = dueMap.get(m);
      const isCurrentMonth = year === currentYear && m === currentMonth;

      // Correlate confirmed collection details for cycle (year, m)
      const matchingPayments = clientPayments.filter((p) => {
        if (p.allocations && p.allocations.length > 0) {
          return p.allocations.some((a) => a.year === year && a.month === m && a.amountMinor > 0);
        }
        return p.targetMonth?.year === year && p.targetMonth?.month === m;
      });

      const latestPayment = matchingPayments[0];
      const isCyclePaidOrPartial = (due?.paidAmountMinor ?? 0) > 0;
      const paidDate = isCyclePaidOrPartial && latestPayment
        ? (latestPayment.collectedAt || (latestPayment as unknown as { createdAt: Date }).createdAt)
        : undefined;
      const collectedBy = isCyclePaidOrPartial
        ? (latestPayment?.agentId as unknown as { name?: string })?.name
        : undefined;
      const walletUsedMinor = isCyclePaidOrPartial
        ? matchingPayments.reduce((acc, p) => acc + (p.walletUsedMinor || 0), 0)
        : 0;
      const walletCreditedMinor = matchingPayments.reduce((acc, p) => acc + (p.walletCreditedMinor || 0), 0);

      if (due) {
        activeMonthsCount++;
        const outstanding = Math.max(
          0,
          due.billedAmountMinor - (due.paidAmountMinor + due.waivedAmountMinor)
        );

        totalBilledMinor = add(totalBilledMinor, due.billedAmountMinor);
        totalPaidMinor = add(totalPaidMinor, due.paidAmountMinor);
        totalWaivedMinor = add(totalWaivedMinor, due.waivedAmountMinor);
        totalOutstandingMinor = add(totalOutstandingMinor, outstanding);

        let status: MonthGridItem['status'] = 'UNPAID';
        let statusLabel = 'Due';
        let note = 'Payment pending';

        if (due.status === MonthlyDueStatus.PAID || outstanding === 0) {
          status = 'PAID';
          statusLabel = 'Paid';
          note = 'Fully settled';
          settledMonthsCount++;
        } else if (due.status === MonthlyDueStatus.WAIVED) {
          status = 'WAIVED';
          statusLabel = 'Waived';
          note = 'Amount waived';
        } else if (due.paidAmountMinor > 0) {
          status = 'PARTIAL';
          statusLabel = 'Partial';
          note = 'Partially paid';
          pendingMonthsCount++;
        } else {
          status = 'UNPAID';
          pendingMonthsCount++;
          if (year < currentYear || (year === currentYear && m < currentMonth)) {
            statusLabel = 'Overdue';
            note = 'Payment overdue';
          } else {
            statusLabel = 'Due';
            note = 'Payment pending';
          }
        }

        months.push({
          month: m,
          monthName,
          status,
          statusLabel,
          note,
          billedMinor: due.billedAmountMinor,
          paidMinor: due.paidAmountMinor,
          waivedMinor: due.waivedAmountMinor,
          outstandingMinor: outstanding,
          dueDate: due.dueDate,
          paidDate,
          collectedBy,
          walletUsedMinor,
          walletCreditedMinor,
          isCurrentMonth,
          isBeforeActivation: false,
          isFuture: false,
        });
      } else {
        // No due document exists yet
        const isBeforeActivation =
          year < startYear || (year === startYear && m < startMonth);
        const isFuture =
          year > currentYear || (year === currentYear && m > currentMonth);

        let status: MonthGridItem['status'] = 'NOT_ACTIVE';
        let statusLabel = 'Not Active';
        let note = `Account registered in ${MONTH_NAMES[startMonth - 1] || 'Month ' + startMonth} ${startYear}`;

        if (isBeforeActivation) {
          status = 'NOT_ACTIVE';
          statusLabel = 'Not Active';
          note = `Pre-activation (Joined ${MONTH_NAMES[startMonth - 1] || 'Month ' + startMonth} ${startYear})`;
          preActiveMonthsCount++;
        } else if (isFuture) {
          status = 'UPCOMING';
          statusLabel = 'Upcoming';
          note = `Upcoming cycle (${monthName} ${year})`;
          upcomingMonthsCount++;
        } else {
          // Past or current month when client was active, but no due was generated
          status = 'UNBILLED';
          statusLabel = 'Unbilled';
          note = 'No billing due generated';
          activeMonthsCount++;
        }

        months.push({
          month: m,
          monthName,
          status,
          statusLabel,
          note,
          billedMinor: 0,
          paidMinor: 0,
          waivedMinor: 0,
          outstandingMinor: 0,
          paidDate,
          collectedBy,
          walletUsedMinor,
          walletCreditedMinor,
          isCurrentMonth,
          isBeforeActivation,
          isFuture,
        });
      }
    }

    // Parallel fetch recent payments, ledger entries, wallet transactions
    const [recentPayments, recentLedgerEntries, recentWalletTransactions] = await Promise.all([
      PaymentModel.find({ clientId: client._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .populate('agentId', 'name role')
        .lean(),
      LedgerEntryModel.find({ clientId: client._id })
        .sort({ occurredAt: -1 })
        .limit(15)
        .populate('createdBy', 'name')
        .lean(),
      WalletTransactionModel.find({ clientId: client._id })
        .sort({ createdAt: -1 })
        .limit(10)
        .populate('createdBy', 'name')
        .lean(),
    ]);

    return {
      client: client as unknown as Client360View['client'],
      calendarGrid: {
        year,
        months,
        yearSummary: {
          totalBilledMinor,
          totalPaidMinor,
          totalWaivedMinor,
          totalOutstandingMinor,
          collectionRatePercent:
            totalBilledMinor > 0
              ? Math.round((totalPaidMinor / totalBilledMinor) * 100)
              : 100,
          activeMonthsCount,
          settledMonthsCount,
          pendingMonthsCount,
          preActiveMonthsCount,
          upcomingMonthsCount,
        },
      },
      recentPayments,
      recentLedgerEntries,
      recentWalletTransactions,
    };
  }

  /**
   * Updates basic information of a client.
   */
  async updateClient(
    id: string,
    input: UpdateClientInput,
    actorId: Types.ObjectId,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<ClientDocument> {
    const client = await this.clientRepo.findById(id);
    if (!client) {
      throw new AppError(404, 'NOT_FOUND', 'Client not found');
    }

    const update: Partial<ClientDocument> = {};
    if (input.name) update.name = input.name.trim();
    if (input.address) update.address = input.address.trim();
    if (input.phone) update.phone = input.phone.trim();
    if (input.whatsapp !== undefined) update.whatsapp = input.whatsapp?.trim();
    if (input.email !== undefined) update.email = input.email?.trim() || undefined;

    if (input.collectionType !== undefined) {
      update.collectionType = input.collectionType;
    }

    const effectiveCollectionType = input.collectionType !== undefined ? input.collectionType : client.collectionType;

    if (effectiveCollectionType === CollectionType.ONLINE) {
      update.assignedAgentId = undefined;
    } else if (input.assignedAgentId !== undefined) {
      if (input.assignedAgentId) {
        const agent = await UserModel.findById(input.assignedAgentId);
        if (!agent || agent.status !== UserStatus.ACTIVE) {
          throw new AppError(400, 'INVALID_AGENT', 'Assigned agent does not exist or is inactive');
        }
        update.assignedAgentId = new Types.ObjectId(input.assignedAgentId);
      } else {
        update.assignedAgentId = undefined;
      }
    }
    if (input.notes !== undefined) update.notes = input.notes?.trim() || undefined;
    if (input.monthlyAmountMinor !== undefined) {
      assertMinorUnit(input.monthlyAmountMinor, 'monthlyAmountMinor');
      update.monthlyAmountMinor = input.monthlyAmountMinor;
    }
    if (input.macId !== undefined) {
      update.macId = input.macId?.trim() || undefined;
    }
    if (input.additionalProviderIds !== undefined) {
      update.additionalProviderIds = ((input.additionalProviderIds || []) as string[]).map(
        (id) => new Types.ObjectId(id)
      );
    }
    if (input.subscriptions !== undefined && input.subscriptions.length > 0) {
      const processedSubscriptions: ISubscription[] = [];
      for (const subInput of input.subscriptions) {
        let subAmountMinor =
          input.monthlyAmountMinor !== undefined
            ? input.monthlyAmountMinor
            : client.monthlyAmountMinor;
        if (subInput.amountMinor !== undefined && subInput.amountMinor >= 0) {
          subAmountMinor = subInput.amountMinor;
        }
        assertMinorUnit(subAmountMinor, 'subscription amount');

        processedSubscriptions.push({
          serviceType: subInput.serviceType,
          providerId: new Types.ObjectId(subInput.providerId),
          planName: subInput.planName || undefined,
          planAmountSnapshotMinor: subAmountMinor,
          boxNumber: (subInput.boxNumber || subInput.macId || input.macId || client.macId) || undefined,
          macId: (subInput.macId || input.macId || client.macId) || undefined,
          additionalProviderIds: ((subInput.additionalProviderIds || input.additionalProviderIds || []) as string[]).map(
            (pid: string) => new Types.ObjectId(pid)
          ),
          startedAt: subInput.startedAt || new Date(),
          isActive: true,
        });
      }
      update.subscriptions = processedSubscriptions;
    }

    const updated = await this.clientRepo.update(id, update);
    if (!updated) {
      throw new AppError(404, 'NOT_FOUND', 'Client not found');
    }

    await createAuditLog({
      actorId,
      action: 'CLIENT_UPDATED',
      entity: 'Client',
      entityId: updated._id.toString(),
      after: { update },
      ip: reqMeta?.ip,
      userAgent: reqMeta?.userAgent,
    });

    const populated = await this.clientRepo.findByIdWithDetails(updated._id);
    return populated || updated;
  }

  /**
   * Suspends a client (Temporary or Permanent).
   */
  async suspendClient(
    id: string,
    input: SuspendClientInput,
    actorId: Types.ObjectId,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<ClientDocument> {
    const client = await this.clientRepo.findById(id);
    if (!client) {
      throw new AppError(404, 'NOT_FOUND', 'Client not found');
    }

    if (
      client.status === ClientStatus.SUSPENDED_TEMPORARY ||
      client.status === ClientStatus.SUSPENDED_PERMANENT
    ) {
      throw new AppError(400, 'ALREADY_SUSPENDED', `Client is already ${client.status}`);
    }

    // Permanent suspension requires confirmation name match
    if (input.type === SuspensionType.PERMANENT) {
      if (!input.confirmationName || input.confirmationName.trim() !== client.name.trim()) {
        throw new AppError(
          400,
          'CONFIRMATION_MISMATCH',
          'Confirmation name does not match the client name'
        );
      }
      client.status = ClientStatus.SUSPENDED_PERMANENT;
    } else {
      client.status = ClientStatus.SUSPENDED_TEMPORARY;
    }

    client.suspension = {
      type: input.type,
      reason: input.reason.trim(),
      from: input.from ? new Date(input.from) : new Date(),
      until: input.until ? new Date(input.until) : undefined,
      by: actorId,
      confirmationName: input.confirmationName?.trim(),
    };

    await client.save();

    await createAuditLog({
      actorId,
      action: 'CLIENT_SUSPENDED',
      entity: 'Client',
      entityId: client._id.toString(),
      after: {
        type: input.type,
        reason: input.reason,
        from: client.suspension?.from,
        until: client.suspension?.until,
      },
      ip: reqMeta?.ip,
      userAgent: reqMeta?.userAgent,
    });

    // Notify administrators and assigned agent of client suspension
    await notificationService.createNotification({
      recipientRole: UserRole.ADMIN,
      title: `Client Suspended: ${client.name} (${client.clientCode})`,
      message: `${client.name} (${client.clientCode}) has been suspended (${input.type.toLowerCase()}). Reason: ${input.reason}`,
      type: 'SUSPENSION',
      severity: 'WARNING',
      metadata: {
        clientId: client._id,
        clientCode: client.clientCode,
        clientName: client.name,
        suspensionType: input.type,
        reason: input.reason,
        from: client.suspension?.from,
        until: client.suspension?.until,
      },
    });

    if (client.assignedAgentId) {
      await notificationService.createNotification({
        recipientId: client.assignedAgentId,
        title: `Assigned Client Suspended: ${client.name}`,
        message: `${client.name} (${client.clientCode}) has been suspended. Reason: ${input.reason}`,
        type: 'SUSPENSION',
        severity: 'WARNING',
        metadata: {
          clientId: client._id,
          clientCode: client.clientCode,
          clientName: client.name,
          suspensionType: input.type,
          reason: input.reason,
        },
      });
    }

    const populated = await this.clientRepo.findByIdWithDetails(client._id);
    return populated || client;
  }

  /**
   * Lifts suspension and restores client to ACTIVE.
   */
  async reinstateClient(
    id: string,
    actorId: Types.ObjectId,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<ClientDocument> {
    const client = await this.clientRepo.findById(id);
    if (!client) {
      throw new AppError(404, 'NOT_FOUND', 'Client not found');
    }

    if (
      client.status !== ClientStatus.SUSPENDED_TEMPORARY &&
      client.status !== ClientStatus.SUSPENDED_PERMANENT
    ) {
      throw new AppError(400, 'NOT_SUSPENDED', 'Client is not currently suspended');
    }

    const previousStatus = client.status;
    const previousSuspension = client.suspension;

    client.status = ClientStatus.ACTIVE;
    client.set('suspension', undefined);
    await ClientModel.updateOne({ _id: client._id }, { $unset: { suspension: 1 } });
    await client.save();

    await createAuditLog({
      actorId,
      action: 'CLIENT_REINSTATED',
      entity: 'Client',
      entityId: client._id.toString(),
      before: {
        previousStatus,
        previousSuspension,
      },
      ip: reqMeta?.ip,
      userAgent: reqMeta?.userAgent,
    });

    // Notify administrators and assigned agent of client reinstatement
    await notificationService.createNotification({
      recipientRole: UserRole.ADMIN,
      title: `Client Reactivated: ${client.name} (${client.clientCode})`,
      message: `${client.name} (${client.clientCode}) has been reactivated and service connection restored.`,
      type: 'REINSTATEMENT',
      severity: 'SUCCESS',
      metadata: {
        clientId: client._id,
        clientCode: client.clientCode,
        clientName: client.name,
        actorId,
      },
    });

    if (client.assignedAgentId) {
      await notificationService.createNotification({
        recipientId: client.assignedAgentId,
        title: `Assigned Client Reactivated: ${client.name}`,
        message: `${client.name} (${client.clientCode}) has been reactivated and restored to active status.`,
        type: 'REINSTATEMENT',
        severity: 'SUCCESS',
        metadata: {
          clientId: client._id,
          clientCode: client.clientCode,
          clientName: client.name,
        },
      });
    }

    const populated = await this.clientRepo.findByIdWithDetails(client._id);
    return populated || client;
  }

  /**
   * Adds a remark to client thread.
   */
  async addRemark(
    id: string,
    text: string,
    actorId: Types.ObjectId
  ): Promise<ClientDocument> {
    const client = await this.clientRepo.findById(id);
    if (!client) {
      throw new AppError(404, 'NOT_FOUND', 'Client not found');
    }

    client.remarks.push({
      text: text.trim(),
      createdBy: actorId,
      createdAt: new Date(),
    });

    await client.save();

    const populated = await this.clientRepo.findByIdWithDetails(client._id);
    return populated || client;
  }

  /**
   * Soft deletes a client. Blocks deletion if client has outstanding balance.
   */
  async deleteClient(
    id: string,
    actorId: Types.ObjectId,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<void> {
    const client = await this.clientRepo.findById(id);
    if (!client) {
      throw new AppError(404, 'NOT_FOUND', 'Client not found');
    }

    if (client.outstandingBalanceMinor > 0) {
      throw new AppError(
        400,
        'HAS_OUTSTANDING_BALANCE',
        `Cannot delete client with outstanding dues of ${format(client.outstandingBalanceMinor)}. Please clear or waive outstanding balance first.`
      );
    }

    await this.clientRepo.softDelete(id);

    await createAuditLog({
      actorId,
      action: 'CLIENT_DELETED',
      entity: 'Client',
      entityId: client._id.toString(),
      after: { clientCode: client.clientCode, name: client.name },
      ip: reqMeta?.ip,
      userAgent: reqMeta?.userAgent,
    });
  }

  /**
   * Requests collection amount editing permission from Super Admin.
   * Enforces a strict 1-hour cooldown between subsequent requests for the same client.
   */
  async requestCollectionEdit(
    clientId: string,
    paymentId: string | undefined,
    reason: string,
    actorId: Types.ObjectId
  ): Promise<ClientDocument> {
    const client = await this.clientRepo.findById(clientId);
    if (!client) throw new AppError(404, 'NOT_FOUND', 'Client not found');

    if (client.collectionEditUnlock?.isUnlocked) {
      throw new AppError(
        400,
        'ALREADY_UNLOCKED',
        'Collection edit is already unlocked and approved by Super Admin for this client.'
      );
    }

    // 1-Hour Cooldown Enforcement between correction requests for the same client
    if (client.collectionEditUnlock?.requestedAt) {
      const elapsedMs = Date.now() - new Date(client.collectionEditUnlock.requestedAt).getTime();
      const ONE_HOUR_MS = 60 * 60 * 1000;
      if (elapsedMs < ONE_HOUR_MS) {
        const remainingMinutes = Math.max(1, Math.ceil((ONE_HOUR_MS - elapsedMs) / (60 * 1000)));
        throw new AppError(
          429,
          'EDIT_REQUEST_COOLDOWN',
          `An edit request was already submitted recently for this client. Please wait ${remainingMinutes} minute${remainingMinutes > 1 ? 's' : ''} before resending another request.`
        );
      }
    }

    const actor = await UserModel.findById(actorId);
    let targetPayment = paymentId ? await PaymentModel.findById(paymentId) : null;
    if (!targetPayment) {
      targetPayment = await PaymentModel.findOne({
        clientId: client._id,
        status: PaymentStatus.POSTED,
      }).sort({ collectedAt: -1 });
    }

    client.collectionEditUnlock = {
      isUnlocked: false,
      paymentId: targetPayment?._id,
      requestedBy: actorId,
      requestedAt: new Date(),
      requestNote: reason.trim(),
      targetMonth: targetPayment?.targetMonth,
    };

    client.remarks.push({
      text: `[Correction Requested]: ${actor?.name || 'Agent'} requested collection correction for ${client.name} (${targetPayment?.receiptNo || 'recent payment'}). Reason: ${reason.trim()}`,
      createdBy: actorId,
      createdAt: new Date(),
    });

    await client.save();

    try {
      await notificationService.createNotification({
        recipientRole: UserRole.SUPER_ADMIN,
        title: `Collection Edit Request: ${client.name} (${client.clientCode})`,
        message: `${actor?.name || 'Field Agent'} requested an edit to payment ${
          targetPayment?.receiptNo ? `(${targetPayment.receiptNo})` : ''
        } for ${client.name} (${client.clientCode}). Reason: "${reason.trim()}"`,
        type: 'COLLECTION_EDIT_REQUEST',
        severity: 'WARNING',
        metadata: {
          clientId: client._id.toString(),
          clientName: client.name,
          clientCode: client.clientCode,
          paymentId: targetPayment?._id?.toString(),
          receiptNo: targetPayment?.receiptNo,
          amountMinor: targetPayment?.amountReceivedMinor,
          targetMonth: targetPayment?.targetMonth,
          requestedBy: actorId.toString(),
          agentName: actor?.name || 'Field Agent',
          reason: reason.trim(),
        },
      });
    } catch {
      // Non-fatal
    }

    const populated = await this.clientRepo.findByIdWithDetails(client._id);
    return populated || client;
  }

  /**
   * Super Admin approves collection amount editing permission for a specific client & cycle.
   */
  async approveCollectionEdit(
    clientId: string,
    paymentId: string | undefined,
    reason: string | undefined,
    actorId: Types.ObjectId
  ): Promise<ClientDocument> {
    const client = await this.clientRepo.findById(clientId);
    if (!client) throw new AppError(404, 'NOT_FOUND', 'Client not found');

    const admin = await UserModel.findById(actorId);

    let targetPayment = paymentId ? await PaymentModel.findById(paymentId) : null;
    if (!targetPayment) {
      targetPayment = await PaymentModel.findOne({
        clientId: client._id,
        status: PaymentStatus.POSTED,
      }).sort({ collectedAt: -1 });
    }

    client.collectionEditUnlock = {
      isUnlocked: true,
      paymentId: targetPayment?._id,
      unlockedBy: actorId,
      unlockedAt: new Date(),
      reason: reason?.trim() || 'Super Admin approved collection correction',
      targetMonth: targetPayment?.targetMonth,
      requestedBy: client.collectionEditUnlock?.requestedBy,
      requestedAt: client.collectionEditUnlock?.requestedAt,
      requestNote: client.collectionEditUnlock?.requestNote,
    };

    client.remarks.push({
      text: `[Collection Edit Approved]: Super Admin ${admin?.name || 'Admin'} approved collection edit for ${client.name}.`,
      createdBy: actorId,
      createdAt: new Date(),
    });

    await client.save();

    const targetAgentId = client.collectionEditUnlock?.requestedBy || client.assignedAgentId;
    try {
      await notificationService.createNotification({
        recipientId: targetAgentId ? new mongoose.Types.ObjectId(targetAgentId.toString()) : undefined,
        recipientRole: UserRole.COLLECTION_AGENT,
        title: 'Collection Edit Approved',
        message: `Super Admin approved collection amount edit for ${client.name} (${client.clientCode}). You can now edit the collection entry.`,
        type: 'SYSTEM',
        severity: 'SUCCESS',
        metadata: {
          clientId: client._id.toString(),
          clientName: client.name,
          clientCode: client.clientCode,
          paymentId: targetPayment?._id?.toString(),
          receiptNo: targetPayment?.receiptNo,
          approvedBy: actorId.toString(),
          adminName: admin?.name || 'Super Admin',
        },
      });
    } catch {
      // Non-fatal
    }

    const populated = await this.clientRepo.findByIdWithDetails(client._id);
    return populated || client;
  }

  /**
   * Super Admin revokes collection edit permission.
   */
  async revokeCollectionEdit(
    clientId: string,
    actorId: Types.ObjectId
  ): Promise<ClientDocument> {
    const client = await this.clientRepo.findById(clientId);
    if (!client) throw new AppError(404, 'NOT_FOUND', 'Client not found');

    if (client.collectionEditUnlock) {
      client.collectionEditUnlock.isUnlocked = false;
    }

    client.remarks.push({
      text: `[Collection Edit Revoked]: Super Admin revoked collection edit permission for ${client.name}.`,
      createdBy: actorId,
      createdAt: new Date(),
    });

    await client.save();
    const populated = await this.clientRepo.findByIdWithDetails(client._id);
    return populated || client;
  }

  /**
   * Corrects a mistakenly entered collection in an atomic ACID transaction.
   * Reverses previous payment allocations & ledger, applies new payment, updates balances, and re-engages the lock.
   */
  async correctCollection(
    clientId: string,
    paymentId: string | undefined,
    input: {
      amountMinor: number;
      method: PaymentMethod;
      referenceNo?: string;
      remarks?: string;
    },
    actorId: Types.ObjectId,
    reqMeta?: { ip?: string; userAgent?: string }
  ): Promise<{ payment: InstanceType<typeof PaymentModel>; client: ClientDocument }> {
    assertMinorUnit(input.amountMinor, 'amountMinor');
    if (input.amountMinor <= 0) {
      throw new AppError(400, 'INVALID_AMOUNT', 'Collection amount must be greater than zero');
    }

    const actor = await UserModel.findById(actorId);
    const clientCheck = await this.clientRepo.findById(clientId);
    if (!clientCheck) throw new AppError(404, 'NOT_FOUND', 'Client not found');

    // Scoping & permission verification
    if (actor?.role === UserRole.COLLECTION_AGENT) {
      if (!clientCheck.collectionEditUnlock?.isUnlocked) {
        throw new AppError(
          403,
          'EDIT_NOT_APPROVED',
          'Collection editing has not been approved by Super Admin for this client.'
        );
      }
    }

    const targetPaymentId = paymentId || clientCheck.collectionEditUnlock?.paymentId;
    if (!targetPaymentId) {
      throw new AppError(400, 'PAYMENT_ID_REQUIRED', 'Payment to correct was not specified');
    }

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const clientDoc = await ClientModel.findById(clientId).session(session);
      if (!clientDoc) throw new AppError(404, 'NOT_FOUND', 'Client not found');

      const oldPayment = await PaymentModel.findById(targetPaymentId).session(session);
      if (!oldPayment) throw new AppError(404, 'NOT_FOUND', 'Payment to correct not found');
      if (oldPayment.status === PaymentStatus.VOIDED) {
        throw new AppError(400, 'ALREADY_VOIDED', 'Payment has already been voided or corrected');
      }

      // 1. REVERSE PREVIOUS ALLOCATIONS FROM DUES
      let totalDuesRestored = 0;
      for (const alloc of oldPayment.allocations || []) {
        const due = await MonthlyDueModel.findById(alloc.monthlyDueId).session(session);
        if (due) {
          due.paidAmountMinor = sub(due.paidAmountMinor, alloc.amountMinor);
          due.status = determineDueStatus(due.billedAmountMinor, due.paidAmountMinor, due.waivedAmountMinor);
          await due.save({ session });

          totalDuesRestored = add(totalDuesRestored, alloc.amountMinor);

          // Ledger Reversal
          await LedgerEntryModel.create(
            [
              {
                clientId: clientDoc._id,
                entryType: LedgerEntryType.REVERSAL,
                debitMinor: alloc.amountMinor,
                creditMinor: 0,
                refPaymentId: oldPayment._id,
                refMonthlyDueId: due._id,
                description: `Correction Reversal: Reversal of payment ${oldPayment.receiptNo} applied to ${due.year}-${due.month}`,
                occurredAt: new Date(),
                createdBy: actorId,
              },
            ],
            { session }
          );
        }
      }

      // 2. REVERSE PREVIOUS WALLET CREDIT IF ANY
      if (oldPayment.walletCreditedMinor > 0) {
        const newWalletBal = sub(clientDoc.walletBalanceMinor, oldPayment.walletCreditedMinor);
        if (newWalletBal < 0) {
          throw new AppError(
            400,
            'INSUFFICIENT_WALLET_BALANCE',
            'Cannot correct payment because credited wallet funds were already utilized.'
          );
        }

        const [walletTx] = await WalletTransactionModel.create(
          [
            {
              clientId: clientDoc._id,
              type: WalletTransactionType.REVERSAL,
              amountMinor: oldPayment.walletCreditedMinor,
              direction: 'OUT',
              balanceAfterMinor: newWalletBal,
              refPaymentId: oldPayment._id,
              note: `Reversal of excess payment from ${oldPayment.receiptNo} for authorized correction`,
              createdBy: actorId,
            },
          ],
          { session }
        );

        await LedgerEntryModel.create(
          [
            {
              clientId: clientDoc._id,
              entryType: LedgerEntryType.REVERSAL,
              debitMinor: oldPayment.walletCreditedMinor,
              creditMinor: 0,
              refPaymentId: oldPayment._id,
              refWalletTxId: walletTx?._id,
              description: `Correction Reversal: Reversal of wallet credit from ${oldPayment.receiptNo}`,
              occurredAt: new Date(),
              createdBy: actorId,
            },
          ],
          { session }
        );

        clientDoc.walletBalanceMinor = newWalletBal;
      }

      // Restore client outstanding dues balance
      clientDoc.outstandingBalanceMinor = add(clientDoc.outstandingBalanceMinor, totalDuesRestored);

      // Mark old payment as VOIDED
      oldPayment.status = PaymentStatus.VOIDED;
      oldPayment.voidedBy = actorId;
      oldPayment.voidReason = `Superseded by corrected collection approved by Super Admin. ${input.remarks || ''}`.trim();
      oldPayment.voidedAt = new Date();
      await oldPayment.save({ session });

      // 3. APPLY NEW CORRECTED PAYMENT
      const targetYear = oldPayment.targetMonth?.year || new Date().getFullYear();
      const targetMonth = oldPayment.targetMonth?.month || new Date().getMonth() + 1;

      const dues = await MonthlyDueModel.find({
        clientId: clientDoc._id,
        status: { $ne: 'PAID' },
      })
        .sort({ year: 1, month: 1 })
        .session(session);

      const duesForAlloc = dues.map((d) => ({
        id: d._id.toString(),
        year: d.year,
        month: d.month,
        billedMinor: d.billedAmountMinor,
        paidMinor: d.paidAmountMinor,
        waivedMinor: d.waivedAmountMinor,
      }));

      const preview = calculateAllocation(
        duesForAlloc,
        input.amountMinor,
        targetYear,
        targetMonth,
        clientDoc.walletBalanceMinor
      );

      const allocationsRecord: Array<{
        monthlyDueId: mongoose.Types.ObjectId;
        year: number;
        month: number;
        amountMinor: number;
      }> = [];

      for (const alloc of preview.allocations) {
        if (alloc.allocatedMinor > 0) {
          const dueDoc = dues.find((d) => d._id.toString() === alloc.dueId);
          if (dueDoc) {
            dueDoc.paidAmountMinor = add(dueDoc.paidAmountMinor, alloc.allocatedMinor);
            dueDoc.status = alloc.statusAfter;
            await dueDoc.save({ session });

            allocationsRecord.push({
              monthlyDueId: dueDoc._id,
              year: dueDoc.year,
              month: dueDoc.month,
              amountMinor: alloc.allocatedMinor,
            });
          }
        }
      }

      const seq = await getNextSequence('receiptNo', session);
      const newReceiptNo = formatReceiptNo(seq);

      const [newPayment] = await PaymentModel.create(
        [
          {
            receiptNo: newReceiptNo,
            clientId: clientDoc._id,
            agentId: actorId,
            amountReceivedMinor: input.amountMinor,
            method: input.method,
            referenceNo: input.referenceNo?.trim() || undefined,
            targetMonth: { year: targetYear, month: targetMonth },
            remarks: input.remarks
              ? `[Corrected from ${oldPayment.receiptNo}]: ${input.remarks.trim()}`
              : `Corrected from receipt ${oldPayment.receiptNo}`,
            allocations: allocationsRecord,
            walletCreditedMinor: preview.creditedToWalletMinor,
            walletUsedMinor: 0,
            status: PaymentStatus.POSTED,
            idempotencyKey: `corr-${oldPayment._id}-${Date.now()}`,
            source: PaymentSource.WEB,
            collectedAt: new Date(),
          },
        ],
        { session }
      );

      if (!newPayment) {
        throw new AppError(500, 'PAYMENT_FAILED', 'Failed to record corrected payment');
      }

      // Ledger for new payment
      if (preview.allocatedToDuesMinor > 0) {
        await LedgerEntryModel.create(
          [
            {
              clientId: clientDoc._id,
              entryType: LedgerEntryType.PAYMENT,
              debitMinor: 0,
              creditMinor: preview.allocatedToDuesMinor,
              refPaymentId: newPayment._id,
              description: `Corrected Payment collection ${newReceiptNo} (replaces ${oldPayment.receiptNo})`,
              occurredAt: newPayment.collectedAt,
              createdBy: actorId,
            },
          ],
          { session }
        );
      }

      // Wallet credit for excess
      if (preview.creditedToWalletMinor > 0) {
        const [walletTx] = await WalletTransactionModel.create(
          [
            {
              clientId: clientDoc._id,
              type: WalletTransactionType.CREDIT_EXTRA_PAYMENT,
              amountMinor: preview.creditedToWalletMinor,
              direction: 'IN',
              balanceAfterMinor: preview.walletBalanceAfterMinor,
              refPaymentId: newPayment._id,
              note: `Excess payment from corrected receipt ${newReceiptNo}`,
              createdBy: actorId,
            },
          ],
          { session }
        );

        await LedgerEntryModel.create(
          [
            {
              clientId: clientDoc._id,
              entryType: LedgerEntryType.WALLET_IN,
              debitMinor: 0,
              creditMinor: preview.creditedToWalletMinor,
              refPaymentId: newPayment._id,
              refWalletTxId: walletTx?._id,
              description: `Excess payment credited to wallet from corrected receipt ${newReceiptNo}`,
              occurredAt: newPayment.collectedAt,
              createdBy: actorId,
            },
          ],
          { session }
        );
      }

      // Update client balances
      clientDoc.walletBalanceMinor = preview.walletBalanceAfterMinor;
      clientDoc.outstandingBalanceMinor = sub(clientDoc.outstandingBalanceMinor, preview.allocatedToDuesMinor);

      // Consume collection edit unlock permission (locks collection again!)
      clientDoc.collectionEditUnlock = {
        isUnlocked: false,
        paymentId: newPayment._id,
        unlockedAt: undefined,
        reason: undefined,
      };

      // Add remark
      clientDoc.remarks.push({
        text: `[Collection Corrected]: Payment ${oldPayment.receiptNo} (${format(oldPayment.amountReceivedMinor)}) was corrected to ${newReceiptNo} (${format(input.amountMinor)}) by ${actor?.name || 'Agent'}.`,
        createdBy: actorId,
        createdAt: new Date(),
      });

      await clientDoc.save({ session });

      await createAuditLog({
        actorId: actorId.toString(),
        action: 'collections:correct',
        entity: 'Payment',
        entityId: newPayment._id.toString(),
        before: { receiptNo: oldPayment.receiptNo, amountReceivedMinor: oldPayment.amountReceivedMinor },
        after: { receiptNo: newReceiptNo, amountReceivedMinor: input.amountMinor },
        ip: reqMeta?.ip,
        userAgent: reqMeta?.userAgent,
      });

      await session.commitTransaction();

      if (preview.creditedToWalletMinor > 0) {
        try {
          await notificationService.createNotification({
            recipientRole: UserRole.SUPER_ADMIN,
            title: `Wallet Excess Credited on Correction: ${clientDoc.name}`,
            message: `${actor?.name || 'Staff'} updated payment to ${format(input.amountMinor)} for ${clientDoc.name} (${clientDoc.clientCode}) via ${newReceiptNo}. Excess ${format(preview.creditedToWalletMinor)} added to wallet (Balance: ${format(preview.walletBalanceAfterMinor)}).`,
            type: 'WALLET_CREDIT',
            severity: 'SUCCESS',
            metadata: {
              clientId: clientDoc._id.toString(),
              clientCode: clientDoc.clientCode,
              clientName: clientDoc.name,
              paymentId: newPayment._id.toString(),
              receiptNo: newReceiptNo,
              collectedAmountMinor: input.amountMinor,
              creditedToWalletMinor: preview.creditedToWalletMinor,
              walletBalanceAfterMinor: preview.walletBalanceAfterMinor,
              actorId: actorId.toString(),
              agentName: actor?.name || 'Staff',
            },
          });
        } catch {
          // Non-fatal
        }
      }

      const populatedClient = await this.clientRepo.findByIdWithDetails(clientDoc._id);
      return {
        payment: newPayment,
        client: populatedClient || clientDoc,
      };
    } catch (err) {
      await session.abortTransaction();
      throw err;
    } finally {
      await session.endSession();
    }
  }
}

export const clientRepository = new ClientRepository();
export const clientService = new ClientService(clientRepository);
