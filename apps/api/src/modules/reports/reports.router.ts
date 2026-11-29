import { Router, type Request, type Response, type NextFunction } from 'express';
import { exportService } from './export.service.js';
import { ClientModel } from '../clients/client.model.js';
import { PaymentModel } from '../payments/payment.model.js';
import { duesService } from '../dues/dues.service.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requirePermission } from '../../middleware/rbac.middleware.js';
import { PERM_REPORTS_EXPORT, format, formatDate } from '@cabledesk/shared';

const router: Router = Router();

router.use(requireAuth);
router.use(requirePermission(PERM_REPORTS_EXPORT));

async function sendExport(
  res: Response,
  data: Record<string, unknown>[],
  columns: { key: string; label: string }[],
  baseName: string,
  formatType: string
) {
  const timestamp = new Date().toISOString().slice(0, 10);
  const filename = `${baseName}_${timestamp}`;

  if (formatType === 'xlsx') {
    const buffer = await exportService.exportToXlsx(data, columns, baseName);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
    res.send(buffer);
  } else if (formatType === 'pdf') {
    const buffer = await exportService.exportToPdf(baseName.replace(/-/g, ' ').toUpperCase(), data, columns);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
    res.send(buffer);
  } else {
    // Default to CSV
    const buffer = exportService.exportToCsv(data, columns);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
    res.send(buffer);
  }
}

// ─── Export Clients ───────────────────────────────────────────────────────────
router.get('/export/clients', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const formatType = (req.query.format as string) || 'csv';
    const clients = await ClientModel.find({
      $or: [{ deletedAt: { $exists: false } }, { deletedAt: null }],
    })
      .sort({ clientCode: 1 })
      .lean();

    const data = clients.map((c) => ({
      clientCode: c.clientCode,
      name: c.name,
      phone: c.phone,
      address: c.address,
      status: c.status,
      monthlyPlan: format(c.monthlyAmountMinor),
      outstanding: format(c.outstandingBalanceMinor),
      wallet: format(c.walletBalanceMinor),
    }));

    const columns = [
      { key: 'clientCode', label: 'Client Code' },
      { key: 'name', label: 'Customer Name' },
      { key: 'phone', label: 'Phone' },
      { key: 'address', label: 'Address' },
      { key: 'status', label: 'Status' },
      { key: 'monthlyPlan', label: 'Monthly Plan' },
      { key: 'outstanding', label: 'Outstanding Due' },
      { key: 'wallet', label: 'Wallet Balance' },
    ];

    await sendExport(res, data, columns, 'cabledesk-clients', formatType);
  } catch (err) {
    next(err);
  }
});

// ─── Export Collections ───────────────────────────────────────────────────────
router.get('/export/collections', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const formatType = (req.query.format as string) || 'csv';
    const payments = await PaymentModel.find()
      .populate('clientId', 'name clientCode')
      .populate('agentId', 'name')
      .sort({ collectedAt: -1 })
      .limit(1000)
      .lean();

    const data = payments.map((p) => {
      const client = p.clientId as unknown as { name?: string; clientCode?: string } | undefined;
      const agent = p.agentId as unknown as { name?: string } | undefined;

      return {
        receiptNo: p.receiptNo,
        date: formatDate(p.collectedAt),
        clientCode: client?.clientCode || '',
        clientName: client?.name || '',
        amount: format(p.amountReceivedMinor),
        method: p.method,
        referenceNo: p.referenceNo || '—',
        status: p.status,
        collector: agent?.name || 'Admin',
      };
    });

    const columns = [
      { key: 'receiptNo', label: 'Receipt No' },
      { key: 'date', label: 'Payment Date' },
      { key: 'clientCode', label: 'Client Code' },
      { key: 'clientName', label: 'Client Name' },
      { key: 'amount', label: 'Amount Paid' },
      { key: 'method', label: 'Method' },
      { key: 'referenceNo', label: 'Reference No' },
      { key: 'status', label: 'Status' },
      { key: 'collector', label: 'Collected By' },
    ];

    await sendExport(res, data, columns, 'cabledesk-collections', formatType);
  } catch (err) {
    next(err);
  }
});

// ─── Export Overdue Dues ──────────────────────────────────────────────────────
router.get('/export/dues', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const formatType = (req.query.format as string) || 'csv';
    const overdue = await duesService.getOverdueClients({});

    const data = overdue.map((item) => ({
      clientCode: item.clientCode,
      name: item.name,
      phone: item.phone,
      address: item.address,
      pendingAmount: format(item.totalDueMinor),
      oldestMonth: item.oldestDueMonth,
      daysOverdue: item.daysOverdue,
      agent: item.assignedAgentName || 'Unassigned',
    }));

    const columns = [
      { key: 'clientCode', label: 'Client Code' },
      { key: 'name', label: 'Customer Name' },
      { key: 'phone', label: 'Phone' },
      { key: 'address', label: 'Address' },
      { key: 'pendingAmount', label: 'Pending Due' },
      { key: 'oldestMonth', label: 'Oldest Due Month' },
      { key: 'daysOverdue', label: 'Days Overdue' },
      { key: 'agent', label: 'Assigned Agent' },
    ];

    await sendExport(res, data, columns, 'cabledesk-overdue-dues', formatType);
  } catch (err) {
    next(err);
  }
});

export const reportsRouter: Router = router;

