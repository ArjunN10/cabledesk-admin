import PDFDocument from 'pdfkit';
import { getSettings } from '../settings/setting.model.js';
import { PaymentModel } from './payment.model.js';
import { ClientModel } from '../clients/client.model.js';
import { MonthlyDueModel } from '../dues/due.model.js';
import { UserModel } from '../users/user.model.js';
import { AppError } from '../../core/errors/app-error.js';
import { add, assertMinorUnit, format, PaymentStatus, ServiceType } from '@cabledesk/shared';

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

function formatDateIST(date: Date, timezone = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: timezone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatTimeIST(date: Date, timezone = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function getMethodLabel(method: string): string {
  switch (method) {
    case 'CASH':
      return 'Cash Payment';
    case 'UPI':
      return 'UPI / Digital Transfer';
    case 'BANK':
      return 'Bank / NEFT Transfer';
    case 'CARD':
      return 'POS / Card Swipe';
    default:
      return method || 'Cash Payment';
  }
}

function getRoleLabel(role?: string): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'Super Admin';
    case 'COLLECTION_AGENT':
      return 'Collection Agent';
    case 'ACCOUNTANT':
      return 'Accountant';
    default:
      return 'Authorized Staff';
  }
}

export class ReceiptService {
  /**
   * Generates a crisp A4 Digital Cable Vision payment invoice PDF.
   * Deliberately omits wallet balances while surfacing package tariff,
   * month-wise paid breakdown, overdue due balance, and next-month payable projection.
   */
  async generateReceiptPdf(paymentId: string): Promise<Buffer> {
    const payment = await PaymentModel.findById(paymentId);
    if (!payment) {
      throw new AppError(404, 'NOT_FOUND', 'Payment not found');
    }

    const [client, settings, collector, openDues] = await Promise.all([
      ClientModel.findById(payment.clientId)
        .populate('subscriptions.planId', 'name amountMinor')
        .populate('subscriptions.providerId', 'name'),
      getSettings(),
      UserModel.findById(payment.agentId).select('name role'),
      MonthlyDueModel.find({
        clientId: payment.clientId,
        status: { $in: ['UNPAID', 'PARTIAL'] },
      }).sort({ year: 1, month: 1 }),
    ]);

    if (!client) {
      throw new AppError(404, 'NOT_FOUND', 'Client for payment not found');
    }

    const dueIds = (payment.allocations || []).map((d) => d.monthlyDueId);
    const allocatedDues = await MonthlyDueModel.find({ _id: { $in: dueIds } });
    const dueMap = new Map(allocatedDues.map((d) => [d._id.toString(), d]));

    const timezone = settings.timezone || 'Asia/Kolkata';
    const rawBiz = (settings.businessName || '').trim();
    const brandName =
      !rawBiz || rawBiz === 'CableDesk CRM' ? 'Digital Cable Vision' : rawBiz;

    const packageAmountMinor = client.monthlyAmountMinor || 0;
    const remainingDueMinor = Math.max(0, client.outstandingBalanceMinor || 0);
    assertMinorUnit(packageAmountMinor, 'packageAmountMinor');
    assertMinorUnit(remainingDueMinor, 'remainingDueMinor');

    const activeSubs = (client.subscriptions || []).filter((s) => s.isActive !== false);
    const packageSummary =
      activeSubs.length > 0
        ? activeSubs
            .map((s) => {
              const planObj = s.planId as unknown as { name?: string } | undefined;
              const provObj = s.providerId as unknown as { name?: string } | undefined;
              const svc =
                s.serviceType === ServiceType.CABLE_TV
                  ? 'Cable TV'
                  : s.serviceType === ServiceType.INTERNET
                  ? 'Broadband'
                  : 'Combo';
              return [svc, provObj?.name, planObj?.name || s.planName]
                .filter(Boolean)
                .join(' • ');
            })
            .join(', ')
        : 'Monthly Cable / Broadband Package';

    // Determine target/latest paid cycle for Next Month projection
    const latestAlloc =
      payment.allocations && payment.allocations.length > 0
        ? payment.allocations[payment.allocations.length - 1]
        : undefined;
    const baseYear =
      latestAlloc?.year || payment.targetMonth?.year || payment.collectedAt.getFullYear();
    const baseMonth =
      latestAlloc?.month || payment.targetMonth?.month || payment.collectedAt.getMonth() + 1;
    const nextYear = baseMonth === 12 ? baseYear + 1 : baseYear;
    const nextMonth = baseMonth === 12 ? 1 : baseMonth + 1;
    const nextMonthLabel = `${MONTH_NAMES[nextMonth - 1]} ${nextYear}`;
    const paidCycleLabel = `${MONTH_NAMES[baseMonth - 1]} ${baseYear}`;

    const nextMonthPayableMinor =
      remainingDueMinor > 0
        ? add(packageAmountMinor, remainingDueMinor)
        : packageAmountMinor;

    const isVoided = payment.status === PaymentStatus.VOIDED;

    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 36,
        info: {
          Title: `${brandName} Invoice - ${payment.receiptNo}`,
          Author: brandName,
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err: Error) => reject(err));

      const pageW = doc.page.width;
      const contentW = pageW - 72; // 36px left + 36px right
      const leftX = 36;

      // Outer Document Sheet Border & Crisp Top Accent Rule
      doc.rect(24, 24, pageW - 48, doc.page.height - 48).stroke('#CBD5E1');
      doc.rect(24, 24, pageW - 48, 6).fill('#0284C7');

      // ─── 1. Classic Split White Invoice Header ───────────────────────────────
      let drewLogo = false;
      if (settings.logo && /^data:image\/(png|jpe?g);base64,/i.test(settings.logo)) {
        try {
          const base64 = settings.logo.split(',')[1];
          if (base64) {
            const imgBuf = Buffer.from(base64, 'base64');
            doc.roundedRect(leftX, 44, 44, 44, 6).fill('#F8FAFC');
            doc.roundedRect(leftX, 44, 44, 44, 6).stroke('#E2E8F0');
            doc.image(imgBuf, leftX + 4, 48, { fit: [36, 36], align: 'center', valign: 'center' });
            drewLogo = true;
          }
        } catch {
          drewLogo = false;
        }
      }
      if (!drewLogo) {
        doc.roundedRect(leftX, 44, 44, 44, 6).fill('#F0F9FF');
        doc.roundedRect(leftX, 44, 44, 44, 6).stroke('#BAE6FD');
        doc
          .fontSize(13)
          .font('Helvetica-Bold')
          .fillColor('#0284C7')
          .text('DCV', leftX, 59, { width: 44, align: 'center' });
      }

      const titleX = leftX + 56;
      doc
        .fontSize(18)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(brandName, titleX, 46, { width: 250 });
      doc
        .fontSize(8.5)
        .font('Helvetica')
        .fillColor('#64748B')
        .text('Digital Cable TV & High-Speed Broadband Services', titleX, 68, { width: 250 });

      // Right Side: Large INVOICE Heading + Status Pill + Key/Value Meta
      doc
        .fontSize(18)
        .font('Helvetica-Bold')
        .fillColor('#1E293B')
        .text('INVOICE', pageW - 220, 44, { width: 112, align: 'right' });

      const badgeX = pageW - 100;
      doc
        .roundedRect(badgeX, 45, 64, 16, 4)
        .fill(isVoided ? '#FFE4E6' : '#D1FAE5');
      doc
        .fontSize(7.5)
        .font('Helvetica-Bold')
        .fillColor(isVoided ? '#BE123C' : '#047857')
        .text(isVoided ? 'VOIDED' : 'PAID', badgeX, 49.5, {
          width: 64,
          align: 'center',
        });

      const metaLeft = pageW - 225;
      doc.fontSize(8).font('Helvetica').fillColor('#64748B').text('Invoice No:', metaLeft, 68, {
        width: 72,
        align: 'right',
      });
      doc
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(payment.receiptNo, metaLeft + 76, 68, { width: 113, align: 'right' });

      doc.font('Helvetica').fillColor('#64748B').text('Date Paid:', metaLeft, 81, {
        width: 72,
        align: 'right',
      });
      doc
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(
          `${formatDateIST(payment.collectedAt, timezone)}, ${formatTimeIST(payment.collectedAt, timezone)}`,
          metaLeft + 76,
          81,
          { width: 113, align: 'right' }
        );

      doc.font('Helvetica').fillColor('#64748B').text('Billing Cycle:', metaLeft, 94, {
        width: 72,
        align: 'right',
      });
      doc
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(paidCycleLabel, metaLeft + 76, 94, { width: 113, align: 'right' });

      doc
        .strokeColor('#CBD5E1')
        .lineWidth(1.2)
        .moveTo(leftX, 114)
        .lineTo(leftX + contentW, 114)
        .stroke();

      // ─── 2. Billed To & Payment Information (2-Column Executive Layout) ──────
      let y = 128;
      const colGap = 18;
      const colW = (contentW - colGap) / 2;

      // Left: Billed To (Clean Typographic Column)
      doc
        .fontSize(7.5)
        .font('Helvetica-Bold')
        .fillColor('#94A3B8')
        .text('BILLED TO', leftX, y);

      let ly = y + 14;
      doc.fontSize(12).font('Helvetica-Bold').fillColor('#0F172A').text(client.name, leftX, ly, {
        width: colW,
      });
      ly += 17;
      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#475569')
        .text('Client ID: ', leftX, ly, { continued: true })
        .fillColor('#0284C7')
        .text(client.clientCode);
      ly += 13;
      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#475569')
        .text('Phone: ', leftX, ly, { continued: true })
        .font('Helvetica')
        .fillColor('#0F172A')
        .text(client.phone);
      ly += 13;
      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#475569')
        .text('Address: ', leftX, ly, { continued: true })
        .font('Helvetica')
        .fillColor('#334155')
        .text(client.address, { width: colW - 44, height: 24, ellipsis: true });
      ly += 24;
      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#475569')
        .text('Active Package: ', leftX, ly, { continued: true })
        .font('Helvetica')
        .fillColor('#0F172A')
        .text(`${packageSummary} (${format(packageAmountMinor)}/mo)`, {
          width: colW - 68,
          height: 22,
          ellipsis: true,
        });

      // Right: Structured Payment Information Card
      const rightX = leftX + colW + colGap;
      doc
        .fontSize(7.5)
        .font('Helvetica-Bold')
        .fillColor('#94A3B8')
        .text('PAYMENT INFORMATION', rightX, y);

      const pBoxY = y + 14;
      const pBoxH = 88;
      doc.roundedRect(rightX, pBoxY, colW, pBoxH, 6).fill('#F8FAFC');
      doc.roundedRect(rightX, pBoxY, colW, pBoxH, 6).stroke('#E2E8F0');

      let ry = pBoxY + 12;
      const payRows: Array<[string, string]> = [
        ['Payment Method:', getMethodLabel(payment.method)],
        ['Ref / UTR No:', payment.referenceNo ? payment.referenceNo : 'Counter / Direct'],
        ['Channel:', payment.source || 'WEB'],
        [
          'Collected By:',
          collector ? `${collector.name} (${getRoleLabel(collector.role)})` : 'Authorized Staff',
        ],
      ];

      for (const [k, v] of payRows) {
        doc.fontSize(8).font('Helvetica').fillColor('#64748B').text(k, rightX + 12, ry, { width: 85 });
        doc
          .fontSize(8)
          .font('Helvetica-Bold')
          .fillColor('#0F172A')
          .text(v, rightX + 95, ry, { width: colW - 107, align: 'right', ellipsis: true });
        ry += 17.5;
      }

      y = Math.max(ly + 24, pBoxY + pBoxH + 18);
      doc
        .strokeColor('#E2E8F0')
        .lineWidth(1)
        .moveTo(leftX, y)
        .lineTo(leftX + contentW, y)
        .stroke();
      y += 14;

      // ─── 3. Formal 5-Column Accounting Table ─────────────────────────────────
      doc.roundedRect(leftX, y, contentW, 24, 4).fill('#0B192C');
      doc.fontSize(8).font('Helvetica-Bold').fillColor('#FFFFFF');
      doc.text('#', leftX + 10, y + 8, { width: 22 });
      doc.text('DESCRIPTION / BILLING CYCLE', leftX + 34, y + 8, { width: 215 });
      doc.text('PACKAGE', leftX + 255, y + 8, { width: 80, align: 'right' });
      doc.text('AMOUNT PAID', leftX + 340, y + 8, { width: 85, align: 'right' });
      doc.text('DUE STATUS', leftX + 430, y + 8, { width: contentW - 440, align: 'right' });

      y += 26;

      const allocatedDueIdSet = new Set<string>();
      const tableRows: Array<{
        idx: string;
        title: string;
        sub: string;
        billedText: string;
        paidText: string;
        statusText: string;
        isDuePending: boolean;
      }> = [];

      let rowIdx = 1;
      if (payment.allocations && payment.allocations.length > 0) {
        for (const item of payment.allocations) {
          allocatedDueIdSet.add(item.monthlyDueId.toString());
          const due = dueMap.get(item.monthlyDueId.toString());
          const billedMinor = due ? due.billedAmountMinor : packageAmountMinor;
          const monthRemMinor = due
            ? Math.max(0, due.billedAmountMinor - due.paidAmountMinor - due.waivedAmountMinor)
            : 0;
          const mLabel = due
            ? `${MONTH_NAMES[due.month - 1]} ${due.year}`
            : `${MONTH_NAMES[(item.month || baseMonth) - 1]} ${item.year || baseYear}`;
          const plansLabel =
            due?.planSnapshot && due.planSnapshot.length > 0
              ? due.planSnapshot.map((p) => p.planName).filter(Boolean).join(', ')
              : packageSummary;

          tableRows.push({
            idx: String(rowIdx++).padStart(2, '0'),
            title: `Monthly Subscription — ${mLabel}`,
            sub: plansLabel,
            billedText: format(billedMinor),
            paidText: format(item.amountMinor),
            statusText: monthRemMinor > 0 ? `Due: ${format(monthRemMinor)}` : 'Settled',
            isDuePending: monthRemMinor > 0,
          });
        }
      } else {
        tableRows.push({
          idx: String(rowIdx++).padStart(2, '0'),
          title: `Monthly Subscription — ${paidCycleLabel}`,
          sub: packageSummary,
          billedText: format(packageAmountMinor),
          paidText: format(payment.amountReceivedMinor),
          statusText: remainingDueMinor > 0 ? `Due: ${format(remainingDueMinor)}` : 'Settled',
          isDuePending: remainingDueMinor > 0,
        });
      }

      const extraOpenDues = openDues.filter((d) => !allocatedDueIdSet.has(d._id.toString()));
      for (const od of extraOpenDues.slice(0, 3)) {
        const odRem = Math.max(0, od.billedAmountMinor - od.paidAmountMinor - od.waivedAmountMinor);
        if (odRem > 0) {
          tableRows.push({
            idx: String(rowIdx++).padStart(2, '0'),
            title: `Prior Overdue Balance — ${MONTH_NAMES[od.month - 1]} ${od.year}`,
            sub: 'Unpaid Arrears',
            billedText: format(od.billedAmountMinor),
            paidText: '₹0.00',
            statusText: `Due: ${format(odRem)}`,
            isDuePending: true,
          });
        }
      }
      if (extraOpenDues.length > 3) {
        tableRows.push({
          idx: String(rowIdx++).padStart(2, '0'),
          title: `+ ${extraOpenDues.length - 3} earlier unpaid cycle(s)`,
          sub: 'Check subscriber ledger for full breakdown',
          billedText: '—',
          paidText: '₹0.00',
          statusText: 'Pending',
          isDuePending: true,
        });
      }

      for (const row of tableRows) {
        doc.fontSize(8).font('Helvetica').fillColor('#94A3B8').text(row.idx, leftX + 10, y + 6, {
          width: 22,
        });
        doc
          .fontSize(8.5)
          .font('Helvetica-Bold')
          .fillColor('#0F172A')
          .text(row.title, leftX + 34, y + 4, { width: 215, ellipsis: true });
        doc
          .fontSize(7.5)
          .font('Helvetica')
          .fillColor('#64748B')
          .text(row.sub, leftX + 34, y + 16, { width: 215, ellipsis: true });

        doc.fontSize(8.5).font('Helvetica').fillColor('#475569').text(row.billedText, leftX + 255, y + 6, {
          width: 80,
          align: 'right',
        });
        doc
          .fontSize(8.5)
          .font('Helvetica-Bold')
          .fillColor('#0F172A')
          .text(row.paidText, leftX + 340, y + 6, {
            width: 85,
            align: 'right',
          });
        doc
          .fontSize(8.5)
          .font('Helvetica-Bold')
          .fillColor(row.isDuePending ? '#E11D48' : '#059669')
          .text(row.statusText, leftX + 430, y + 6, {
            width: contentW - 440,
            align: 'right',
          });

        y += 30;
        doc.strokeColor('#E2E8F0').lineWidth(0.7).moveTo(leftX, y).lineTo(leftX + contentW, y).stroke();
        y += 2;
      }

      y += 14;

      // ─── 4. Classic Bottom Grid: Next Month Schedule (Left) + Totals (Right) ─
      const botGap = 18;
      const botW = (contentW - botGap) / 2;
      const boxH = 92;

      // Left: Next Month Payment Schedule
      const nextBg = remainingDueMinor > 0 ? '#FFF1F2' : '#F0F9FF';
      const nextBorder = remainingDueMinor > 0 ? '#FECDD3' : '#BAE6FD';
      const nextHeaderColor = remainingDueMinor > 0 ? '#BE123C' : '#0369A1';

      doc.roundedRect(leftX, y, botW, boxH, 6).fill(nextBg);
      doc.roundedRect(leftX, y, botW, boxH, 6).stroke(nextBorder);

      doc
        .fontSize(7.5)
        .font('Helvetica-Bold')
        .fillColor(nextHeaderColor)
        .text(`NEXT MONTH SCHEDULE — ${nextMonthLabel.toUpperCase()}`, leftX + 12, y + 11, {
          width: botW - 24,
        });

      doc
        .fontSize(8.2)
        .font('Helvetica')
        .fillColor('#475569')
        .text('Next Month Package Tariff:', leftX + 12, y + 29);
      doc
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(format(packageAmountMinor), leftX + botW - 108, y + 29, { width: 96, align: 'right' });

      doc
        .fontSize(8.2)
        .font('Helvetica')
        .fillColor('#475569')
        .text('Unpaid Overdue Balance:', leftX + 12, y + 45);
      doc
        .font('Helvetica-Bold')
        .fillColor(remainingDueMinor > 0 ? '#E11D48' : '#059669')
        .text(
          remainingDueMinor > 0 ? `+ ${format(remainingDueMinor)}` : '₹0.00 (None)',
          leftX + botW - 108,
          y + 45,
          { width: 96, align: 'right' }
        );

      doc
        .strokeColor(nextBorder)
        .lineWidth(0.8)
        .moveTo(leftX + 12, y + 63)
        .lineTo(leftX + botW - 12, y + 63)
        .stroke();

      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(
          remainingDueMinor > 0 ? 'Total Needed Next Month:' : 'Next Month Payable:',
          leftX + 12,
          y + 71
        );
      doc
        .fontSize(10.5)
        .font('Helvetica-Bold')
        .fillColor(remainingDueMinor > 0 ? '#E11D48' : '#0284C7')
        .text(format(nextMonthPayableMinor), leftX + botW - 108, y + 70, {
          width: 96,
          align: 'right',
        });

      // Right: Classic Accounting Totals Box
      const totX = leftX + botW + botGap;
      doc.roundedRect(totX, y, botW, boxH, 6).fill('#F8FAFC');
      doc.roundedRect(totX, y, botW, boxH, 6).stroke('#E2E8F0');

      doc
        .fontSize(8.5)
        .font('Helvetica')
        .fillColor('#475569')
        .text('Monthly Package Tariff', totX + 14, y + 14);
      doc
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(format(packageAmountMinor), totX + botW - 114, y + 14, { width: 100, align: 'right' });

      doc
        .fontSize(8.5)
        .font('Helvetica')
        .fillColor('#475569')
        .text(`Amount Paid (${paidCycleLabel})`, totX + 14, y + 33);
      doc
        .font('Helvetica-Bold')
        .fillColor('#047857')
        .text(format(payment.amountReceivedMinor), totX + botW - 114, y + 33, {
          width: 100,
          align: 'right',
        });

      doc
        .strokeColor('#CBD5E1')
        .lineWidth(1.2)
        .moveTo(totX + 14, y + 54)
        .lineTo(totX + botW - 14, y + 54)
        .stroke();

      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(
          remainingDueMinor > 0 ? 'BALANCE DUE (OVERDUE)' : 'TOTAL PAID',
          totX + 14,
          y + 66
        );
      doc
        .fontSize(12)
        .font('Helvetica-Bold')
        .fillColor(remainingDueMinor > 0 ? '#E11D48' : '#047857')
        .text(
          remainingDueMinor > 0 ? format(remainingDueMinor) : format(payment.amountReceivedMinor),
          totX + botW - 114,
          y + 63,
          { width: 100, align: 'right' }
        );

      y += boxH + 14;

      if (payment.remarks) {
        doc.roundedRect(leftX, y, contentW, 24, 4).fill('#F8FAFC');
        doc.roundedRect(leftX, y, contentW, 24, 4).stroke('#E2E8F0');
        doc
          .fontSize(8)
          .font('Helvetica-Bold')
          .fillColor('#475569')
          .text('Notes: ', leftX + 10, y + 8, { continued: true })
          .font('Helvetica')
          .fillColor('#0F172A')
          .text(payment.remarks, { width: contentW - 60, ellipsis: true });
      }

      // ─── 5. Clean Footer Sign-off ────────────────────────────────────────────
      const bottomY = doc.page.height - 86;
      doc.strokeColor('#CBD5E1').lineWidth(0.8).moveTo(leftX, bottomY).lineTo(leftX + contentW, bottomY).stroke();

      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(settings.receiptFooter || `Thank you for choosing ${brandName}!`, leftX, bottomY + 12, {
          width: contentW / 2,
        });

      doc
        .fontSize(7.5)
        .font('Helvetica')
        .fillColor('#64748B')
        .text('Computer-generated official invoice • No physical signature required.', leftX, bottomY + 25, {
          width: contentW / 2 + 60,
        });

      doc
        .fontSize(7)
        .font('Helvetica')
        .fillColor('#94A3B8')
        .text(`Transaction Ref: ${payment._id.toString()}`, leftX + contentW / 2, bottomY + 18, {
          width: contentW / 2,
          align: 'right',
        });

      doc.end();
    });
  }
}

export const receiptService = new ReceiptService();
