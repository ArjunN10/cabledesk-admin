import PDFDocument from 'pdfkit';
import { getSettings } from '../settings/setting.model.js';
import { PaymentModel } from './payment.model.js';
import { ClientModel } from '../clients/client.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { UserModel } from '../users/user.model.js';
import { AppError } from '../../core/errors/app-error.js';
import { format, formatDate } from '@cabledesk/shared';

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

export class ReceiptService {
  /**
   * Generates a printable PDF receipt stream for a payment.
   */
  async generateReceiptPdf(paymentId: string): Promise<Buffer> {
    const payment = await PaymentModel.findById(paymentId);
    if (!payment) {
      throw new AppError(404, 'NOT_FOUND', 'Payment not found');
    }

    const [client, settings, collector] = await Promise.all([
      ClientModel.findById(payment.clientId),
      getSettings(),
      UserModel.findById(payment.agentId),
    ]);

    if (!client) {
      throw new AppError(404, 'NOT_FOUND', 'Client for payment not found');
    }

    // Fetch details of dues cleared in this payment
    const dueIds = (payment.allocations || []).map((d) => d.monthlyDueId);
    const dues = await MonthlyDueModel.find({ _id: { $in: dueIds } });
    const dueMap = new Map(dues.map((d) => [d._id.toString(), d]));

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A5',
        margin: 30,
        info: {
          Title: `Receipt - ${payment.receiptNo}`,
          Author: settings.businessName,
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err: Error) => reject(err));

      // ─── Header ─────────────────────────────────────────────────────────────
      doc.rect(20, 20, doc.page.width - 40, doc.page.height - 40).stroke('#CBD5E1');

      doc
        .fontSize(16)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(settings.businessName, 35, 35, { align: 'center' });

      doc
        .fontSize(9)
        .font('Helvetica')
        .fillColor('#64748B')
        .text('OFFICIAL PAYMENT RECEIPT', { align: 'center' });

      doc.moveDown(0.8);
      doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(35, 75).lineTo(doc.page.width - 35, 75).stroke();

      // ─── Metadata Details ────────────────────────────────────────────────────
      const col1X = 35;
      const col2X = doc.page.width / 2 + 10;
      let y = 85;

      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#334155');
      doc.text('Receipt No:', col1X, y);
      doc.font('Helvetica').text(payment.receiptNo, col1X + 60, y);

      doc.font('Helvetica-Bold').text('Date & Time:', col2X, y);
      doc.font('Helvetica').text(formatDate(payment.collectedAt) + ' ' + payment.collectedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }), col2X + 65, y);

      y += 16;
      doc.font('Helvetica-Bold').text('Client Code:', col1X, y);
      doc.font('Helvetica').text(client.clientCode, col1X + 60, y);

      doc.font('Helvetica-Bold').text('Payment Mode:', col2X, y);
      doc.font('Helvetica').text(payment.method + (payment.referenceNo ? ` (${payment.referenceNo})` : ''), col2X + 65, y);

      y += 16;
      doc.font('Helvetica-Bold').text('Client Name:', col1X, y);
      doc.font('Helvetica').text(client.name, col1X + 60, y);

      doc.font('Helvetica-Bold').text('Phone:', col2X, y);
      doc.font('Helvetica').text(client.phone, col2X + 65, y);

      y += 16;
      doc.font('Helvetica-Bold').text('Address:', col1X, y);
      doc.font('Helvetica').text(client.address, col1X + 60, y, {
        width: doc.page.width - 100,
        height: 24,
      });

      y += 26;
      doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(35, y).lineTo(doc.page.width - 35, y).stroke();
      y += 10;

      // ─── Table Header ────────────────────────────────────────────────────────
      doc.rect(35, y, doc.page.width - 70, 20).fill('#F1F5F9');
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#1E293B');
      doc.text('Description', 45, y + 6);
      doc.text('Amount (INR)', doc.page.width - 120, y + 6, { align: 'right', width: 75 });

      y += 24;

      // ─── Dues Lines ──────────────────────────────────────────────────────────
      doc.font('Helvetica').fontSize(8.5).fillColor('#334155');
      for (const item of payment.allocations || []) {
        const due = dueMap.get(item.monthlyDueId.toString());
        const desc = due
          ? `Subscription Fee - ${MONTH_NAMES[due.month - 1]} ${due.year}`
          : `Subscription Due (${item.monthlyDueId.toString().slice(-6)})`;

        doc.text(desc, 45, y);
        doc.text(format(item.amountMinor), doc.page.width - 120, y, { align: 'right', width: 75 });
        y += 16;
      }

      if (payment.walletCreditedMinor > 0) {
        doc.text('Excess Credited to Client Wallet', 45, y);
        doc.text(format(payment.walletCreditedMinor), doc.page.width - 120, y, { align: 'right', width: 75 });
        y += 16;
      }

      y += 6;
      doc.strokeColor('#CBD5E1').lineWidth(1).moveTo(35, y).lineTo(doc.page.width - 35, y).stroke();
      y += 8;

      // ─── Total Box ───────────────────────────────────────────────────────────
      doc.rect(35, y, doc.page.width - 70, 26).fill('#F8FAFC');
      doc.rect(35, y, doc.page.width - 70, 26).stroke('#CBD5E1');

      doc.fontSize(10).font('Helvetica-Bold').fillColor('#0F172A');
      doc.text('TOTAL AMOUNT RECEIVED', 45, y + 8);
      doc.text(format(payment.amountReceivedMinor), doc.page.width - 140, y + 8, {
        align: 'right',
        width: 95,
      });

      y += 36;

      // ─── Balances Snapshot ───────────────────────────────────────────────────
      doc.fontSize(8).font('Helvetica').fillColor('#64748B');
      doc.text(`Remaining Outstanding Balance: ${format(client.outstandingBalanceMinor)}`, col1X, y);
      doc.text(`Current Wallet Balance: ${format(client.walletBalanceMinor)}`, col2X, y);

      y += 18;
      if (collector) {
        doc.text(`Collected by: ${collector.name} (${collector.role})`, col1X, y);
      }

      // ─── Footer ──────────────────────────────────────────────────────────────
      const bottomY = doc.page.height - 75;
      doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(35, bottomY).lineTo(doc.page.width - 35, bottomY).stroke();

      doc
        .fontSize(8)
        .font('Helvetica-Oblique')
        .fillColor('#64748B')
        .text(settings.receiptFooter || 'Thank you for your business!', 35, bottomY + 8, {
          align: 'center',
        });

      doc
        .fontSize(7)
        .font('Helvetica')
        .fillColor('#94A3B8')
        .text(`This is a computer-generated receipt issued via ${settings.businessName || 'CableDesk CRM'}.`, 35, bottomY + 22, {
          align: 'center',
        });

      doc.end();
    });
  }
}

export const receiptService = new ReceiptService();
