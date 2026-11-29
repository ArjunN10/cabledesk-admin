import mongoose, { Types } from 'mongoose';
import { MonthlyDueModel } from './due.model.js';
import { ClientModel, type IClient } from '../clients/client.model.js';
import { LedgerEntryModel } from '../ledger/ledger.model.js';
import { getSettings } from '../settings/setting.model.js';
import { AppError } from '../../core/errors/app-error.js';
import { createAuditLog } from '../audit/audit.service.js';
import {
  MonthlyDueStatus,
  LedgerEntryType,
  ClientStatus,
  format,
  formatDate,
  add,
  sub,
  generateWhatsAppReminderUrl,
} from '@cabledesk/shared';
import type { AgeingReport, OverdueClientItem } from './dues.types.js';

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

export class DuesService {
  /**
   * Calculates dynamic ageing breakdown across all active clients.
   */
  async getAgeingReport(): Promise<AgeingReport> {
    const match: Record<string, unknown> = {
      status: { $in: [MonthlyDueStatus.UNPAID, MonthlyDueStatus.PARTIAL] },
    };

    const dues = await MonthlyDueModel.find(match)
      .populate('clientId', 'status deletedAt')
      .lean();

    const report: AgeingReport = {
      current_0_30: { count: 0, amountMinor: 0 },
      days_31_60: { count: 0, amountMinor: 0 },
      days_61_90: { count: 0, amountMinor: 0 },
      days_90_plus: { count: 0, amountMinor: 0 },
      totalOverdueMinor: 0,
      totalOverdueClients: 0,
    };

    const overdueClientIds = new Set<string>();
    const now = Date.now();

    for (const due of dues) {
      const client = due.clientId as unknown as
        | (Pick<IClient, 'status' | 'deletedAt'> & {
            _id: Types.ObjectId;
          })
        | null;

      if (!client || client.deletedAt || client.status === ClientStatus.SUSPENDED_PERMANENT) {
        continue;
      }

      const pendingMinor = Math.max(
        0,
        due.billedAmountMinor - (due.paidAmountMinor + due.waivedAmountMinor)
      );

      if (pendingMinor <= 0) continue;

      const dueTime = due.dueDate ? new Date(due.dueDate).getTime() : now;
      const days = Math.max(0, Math.floor((now - dueTime) / (1000 * 60 * 60 * 24)));

      if (days <= 30) {
        report.current_0_30.count += 1;
        report.current_0_30.amountMinor = add(report.current_0_30.amountMinor, pendingMinor);
      } else if (days <= 60) {
        report.days_31_60.count += 1;
        report.days_31_60.amountMinor = add(report.days_31_60.amountMinor, pendingMinor);
      } else if (days <= 90) {
        report.days_61_90.count += 1;
        report.days_61_90.amountMinor = add(report.days_61_90.amountMinor, pendingMinor);
      } else {
        report.days_90_plus.count += 1;
        report.days_90_plus.amountMinor = add(report.days_90_plus.amountMinor, pendingMinor);
      }

      report.totalOverdueMinor = add(report.totalOverdueMinor, pendingMinor);
      overdueClientIds.add(client._id.toString());
    }

    report.totalOverdueClients = overdueClientIds.size;
    return report;
  }

  /**
   * Retrieves list of overdue clients with pre-generated WhatsApp reminder links.
   */
  async getOverdueClients(filters: {
    agentId?: string;
    minDaysOverdue?: number;
  }): Promise<OverdueClientItem[]> {
    const settings = await getSettings();
    const now = new Date();

    const clientQuery: Record<string, unknown> = {
      status: ClientStatus.ACTIVE,
      outstandingBalanceMinor: { $gt: 0 },
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    };

    if (filters.agentId) {
      clientQuery['assignedAgentId'] = new Types.ObjectId(filters.agentId);
    }

    const clients = await ClientModel.find(clientQuery)
      .populate('assignedAgentId', 'name')
      .lean();

    const results: OverdueClientItem[] = [];

    for (const c of clients) {
      // Find oldest unpaid due
      const oldestDue = await MonthlyDueModel.findOne({
        clientId: c._id,
        status: { $in: [MonthlyDueStatus.UNPAID, MonthlyDueStatus.PARTIAL] },
      })
        .sort({ year: 1, month: 1 })
        .lean();

      if (!oldestDue) continue;

      const dueTime = oldestDue.dueDate ? new Date(oldestDue.dueDate).getTime() : now.getTime();
      const daysOverdue = Math.max(0, Math.floor((now.getTime() - dueTime) / (1000 * 60 * 60 * 24)));

      if (filters.minDaysOverdue && daysOverdue < filters.minDaysOverdue) {
        continue;
      }

      const monthName = `${MONTH_NAMES[oldestDue.month - 1]} ${oldestDue.year}`;
      const dueDateStr = oldestDue.dueDate ? formatDate(oldestDue.dueDate) : 'Immediate';

      // Build personalized WhatsApp reminder message from Settings template (auto-identifies service)
      const whatsAppReminderUrl = generateWhatsAppReminderUrl({
        templates: settings.reminderTemplates,
        phone: c.whatsapp || c.phone,
        clientName: c.name,
        clientCode: c.clientCode,
        macId: c.macId || c.subscriptions?.[0]?.macId,
        amountMinor: c.outstandingBalanceMinor,
        monthlyAmountMinor: c.monthlyAmountMinor,
        dueDate: oldestDue.dueDate,
        month: monthName,
        serviceType: c.subscriptions?.[0]?.serviceType,
        address: c.address,
        businessName: settings.businessName,
      });

      const agentObj = c.assignedAgentId as unknown as { name?: string } | undefined;

      results.push({
        clientId: c._id.toString(),
        clientCode: c.clientCode,
        name: c.name,
        phone: c.phone,
        whatsapp: c.whatsapp,
        address: c.address,
        assignedAgentName: agentObj?.name,
        totalDueMinor: c.outstandingBalanceMinor,
        oldestDueMonth: monthName,
        daysOverdue,
        whatsAppReminderUrl,
      });
    }

    return results;
  }

  /**
   * Waives a monthly due with ledger credit entry and client balance update.
   */
  async waiveDue(
    dueId: string,
    reason: string,
    actorId: Types.ObjectId,
    reqMeta?: { ip?: string; userAgent?: string }
  ) {
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
      const due = await MonthlyDueModel.findById(dueId).session(session);
      if (!due) {
        throw new AppError(404, 'NOT_FOUND', 'Monthly due not found');
      }

      if (due.status === MonthlyDueStatus.PAID || due.status === MonthlyDueStatus.WAIVED) {
        throw new AppError(400, 'INVALID_STATUS', `Cannot waive due with status ${due.status}`);
      }

      const client = await ClientModel.findById(due.clientId).session(session);
      if (!client) {
        throw new AppError(404, 'NOT_FOUND', 'Client not found');
      }

      const waivedMinor = Math.max(
        0,
        due.billedAmountMinor - (due.paidAmountMinor + due.waivedAmountMinor)
      );

      if (waivedMinor <= 0) {
        throw new AppError(400, 'ZERO_BALANCE', 'Due has no outstanding balance to waive');
      }

      due.waivedAmountMinor = add(due.waivedAmountMinor, waivedMinor);
      due.status = MonthlyDueStatus.WAIVED;
      await due.save({ session });

      client.outstandingBalanceMinor = sub(client.outstandingBalanceMinor, waivedMinor);
      await client.save({ session });

      await LedgerEntryModel.create(
        [
          {
            clientId: client._id,
            entryType: LedgerEntryType.WAIVER,
            debitMinor: 0,
            creditMinor: waivedMinor,
            refMonthlyDueId: due._id,
            description: `Due waived for ${due.year}-${due.month}: ${reason.trim()}`,
            occurredAt: new Date(),
            createdBy: actorId,
          },
        ],
        { session }
      );

      await session.commitTransaction();

      await createAuditLog({
        actorId,
        action: 'dues:waive',
        entity: 'MonthlyDue',
        entityId: due._id.toString(),
        after: {
          clientId: client._id.toString(),
          waivedAmountMinor: waivedMinor,
          reason,
        },
        ip: reqMeta?.ip,
        userAgent: reqMeta?.userAgent,
      });

      return due;
    } catch (err) {
      await session.abortTransaction();
      throw err;
    } finally {
      await session.endSession();
    }
  }
}

export const duesService = new DuesService();

