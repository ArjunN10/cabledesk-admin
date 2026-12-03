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

      // Outer Executive Frame
      doc.rect(24, 24, pageW - 48, doc.page.height - 48).stroke('#CBD5E1');

      // ─── Top Brand Header Banner ─────────────────────────────────────────────
      doc.rect(24, 24, pageW - 48, 86).fill('#0B192C');
      doc.rect(24, 108, pageW - 48, 3).fill('#06B6D4');

      // Brand Emblem / Logo (PNG/JPEG data URI safe fallback to crisp DCV vector monogram)
      let drewLogo = false;
      if (settings.logo && /^data:image\/(png|jpe?g);base64,/i.test(settings.logo)) {
        try {
          const base64 = settings.logo.split(',')[1];
          if (base64) {
            const imgBuf = Buffer.from(base64, 'base64');
            doc.roundedRect(leftX, 40, 46, 46, 8).fill('#FFFFFF');
            doc.image(imgBuf, leftX + 4, 44, { fit: [38, 38], align: 'center', valign: 'center' });
            drewLogo = true;
          }
        } catch {
          drewLogo = false;
        }
      }
      if (!drewLogo) {
        doc.roundedRect(leftX, 40, 46, 46, 8).fill('#0E2A44');
        doc.roundedRect(leftX, 40, 46, 46, 8).stroke('#06B6D4');
        doc
          .fontSize(14)
          .font('Helvetica-Bold')
          .fillColor('#22D3EE')
          .text('DCV', leftX, 56, { width: 46, align: 'center' });
      }

      // Brand Title & Tagline
      const titleX = leftX + 58;
      doc
        .fontSize(18)
        .font('Helvetica-Bold')
        .fillColor('#FFFFFF')
        .text(brandName, titleX, 44, { width: 280 });
      doc
        .fontSize(8.5)
        .font('Helvetica')
        .fillColor('#94A3B8')
        .text('Digital Cable TV & High-Speed Broadband Services', titleX, 66, { width: 280 });
      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .fillColor('#22D3EE')
        .text('OFFICIAL PAYMENT INVOICE & STATEMENT', titleX, 80, { width: 280 });

      // Right Side Status & Invoice No
      doc
        .fontSize(12)
        .font('Helvetica-Bold')
        .fillColor('#FFFFFF')
        .text(payment.receiptNo, pageW - 220, 44, { width: 184, align: 'right' });
      doc
        .fontSize(8)
        .font('Helvetica')
        .fillColor('#CBD5E1')
        .text(
          `${formatDateIST(payment.collectedAt, timezone)} • ${formatTimeIST(payment.collectedAt, timezone)}`,
          pageW - 220,
          62,
          { width: 184, align: 'right' }
        );

      const badgeX = pageW - 140;
      doc
        .roundedRect(badgeX, 78, 104, 18, 9)
        .fill(isVoided ? '#E11D48' : '#10B981');
      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .fillColor('#FFFFFF')
        .text(isVoided ? 'VOIDED INVOICE' : 'PAID & VERIFIED', badgeX, 83, {
          width: 104,
          align: 'center',
        });

      // ─── 2-Column Bill To & Payment Method Details ───────────────────────────
      let y = 126;
      const cardGap = 14;
      const cardW = (contentW - cardGap) / 2;
      const cardH = 128;

      // Left Card: Subscriber Details
      doc.roundedRect(leftX, y, cardW, cardH, 8).fill('#F8FAFC');
      doc.roundedRect(leftX, y, cardW, cardH, 8).stroke('#E2E8F0');

      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .fillColor('#0284C7')
        .text('BILLED TO (SUBSCRIBER DETAILS)', leftX + 12, y + 10);

      let ly = y + 26;
      doc.fontSize(10.5).font('Helvetica-Bold').fillColor('#0F172A').text(client.name, leftX + 12, ly, {
        width: cardW - 24,
      });
      ly += 15;
      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#334155')
        .text(`Client ID: ${client.clientCode}`, leftX + 12, ly);
      ly += 13;
      doc
        .fontSize(8.5)
        .font('Helvetica')
        .fillColor('#475569')
        .text(`Phone: ${client.phone}`, leftX + 12, ly);
      ly += 13;
      doc
        .fontSize(8)
        .font('Helvetica')
        .fillColor('#475569')
        .text(`Address: ${client.address}`, leftX + 12, ly, {
          width: cardW - 24,
          height: 24,
          ellipsis: true,
        });
      ly += 26;
      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(`Package: ${packageSummary}`, leftX + 12, ly, {
          width: cardW - 24,
          height: 14,
          ellipsis: true,
        });
      ly += 12;
      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .fillColor('#0284C7')
        .text(`Monthly Package Tariff: ${format(packageAmountMinor)} / month`, leftX + 12, ly);

      // Right Card: Payment Information & How Paid
      const rightX = leftX + cardW + cardGap;
      doc.roundedRect(rightX, y, cardW, cardH, 8).fill('#F8FAFC');
      doc.roundedRect(rightX, y, cardW, cardH, 8).stroke('#E2E8F0');

      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .fillColor('#0284C7')
        .text('PAYMENT DETAILS (HOW PAID)', rightX + 12, y + 10);

      let ry = y + 26;
      const metaRows: Array<[string, string]> = [
        ['Payment Date:', `${formatDateIST(payment.collectedAt, timezone)} (${formatTimeIST(payment.collectedAt, timezone)})`],
        ['Billing Cycle:', paidCycleLabel],
        ['Payment Method:', getMethodLabel(payment.method)],
        ['Reference / UTR:', payment.referenceNo ? payment.referenceNo : 'Direct / Counter'],
        [
          'Paid / Collected By:',
          collector ? `${collector.name} (${getRoleLabel(collector.role)})` : 'Authorized Staff',
        ],
        ['Payment Channel:', payment.source || 'WEB'],
      ];

      for (const [k, v] of metaRows) {
        doc.fontSize(8).font('Helvetica-Bold').fillColor('#475569').text(k, rightX + 12, ry, {
          width: 82,
        });
        doc.fontSize(8).font('Helvetica').fillColor('#0F172A').text(v, rightX + 96, ry, {
          width: cardW - 108,
          height: 12,
          ellipsis: true,
        });
        ry += 15.5;
      }

      y += cardH + 16;

      // ─── Itemized Monthly Package & Payments Breakdown Table ─────────────────
      doc
        .fontSize(9)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text('ITEMIZED BILLING & MONTH-WISE PAYMENT BREAKDOWN', leftX, y);
      y += 14;

      // Table Header
      doc.roundedRect(leftX, y, contentW, 24, 4).fill('#0F172A');
      doc.fontSize(8).font('Helvetica-Bold').fillColor('#FFFFFF');
      doc.text('Billing Cycle / Package Description', leftX + 10, y + 8, { width: 225 });
      doc.text('Package / Billed', leftX + 240, y + 8, { width: 85, align: 'right' });
      doc.text('Amount Paid', leftX + 335, y + 8, { width: 85, align: 'right' });
      doc.text('Month Due / Status', leftX + 428, y + 8, { width: contentW - 438, align: 'right' });

      y += 28;

      const allocatedDueIdSet = new Set<string>();
      const tableRows: Array<{
        desc: string;
        billedText: string;
        paidText: string;
        statusText: string;
        isDuePending: boolean;
      }> = [];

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
              ? ` (${due.planSnapshot.map((p) => p.planName).filter(Boolean).join(', ')})`
              : '';

          tableRows.push({
            desc: `Subscription — ${mLabel}${plansLabel}`,
            billedText: format(billedMinor),
            paidText: format(item.amountMinor),
            statusText: monthRemMinor > 0 ? `Due: ${format(monthRemMinor)}` : 'SETTLED',
            isDuePending: monthRemMinor > 0,
          });
        }
      } else {
        tableRows.push({
          desc: `Monthly Subscription — ${paidCycleLabel}`,
          billedText: format(packageAmountMinor),
          paidText: format(payment.amountReceivedMinor),
          statusText: remainingDueMinor > 0 ? `Due: ${format(remainingDueMinor)}` : 'SETTLED',
          isDuePending: remainingDueMinor > 0,
        });
      }

      // Include any OTHER remaining overdue cycles not already shown above
      const extraOpenDues = openDues.filter((d) => !allocatedDueIdSet.has(d._id.toString()));
      for (const od of extraOpenDues.slice(0, 3)) {
        const odRem = Math.max(0, od.billedAmountMinor - od.paidAmountMinor - od.waivedAmountMinor);
        if (odRem > 0) {
          tableRows.push({
            desc: `Previous Overdue — ${MONTH_NAMES[od.month - 1]} ${od.year}`,
            billedText: format(od.billedAmountMinor),
            paidText: '₹0.00',
            statusText: `Overdue: ${format(odRem)}`,
            isDuePending: true,
          });
        }
      }
      if (extraOpenDues.length > 3) {
        tableRows.push({
          desc: `+ ${extraOpenDues.length - 3} additional unpaid billing cycle(s)`,
          billedText: '—',
          paidText: '₹0.00',
          statusText: 'See Account',
          isDuePending: true,
        });
      }

      for (let i = 0; i < tableRows.length; i++) {
        const row = tableRows[i];
        if (!row) continue;
        if (i % 2 === 1) {
          doc.rect(leftX, y - 3, contentW, 20).fill('#F8FAFC');
        }
        doc.fontSize(8.2).font('Helvetica').fillColor('#1E293B').text(row.desc, leftX + 10, y + 2, {
          width: 225,
          height: 14,
          ellipsis: true,
        });
        doc.font('Helvetica').fillColor('#475569').text(row.billedText, leftX + 240, y + 2, {
          width: 85,
          align: 'right',
        });
        doc.font('Helvetica-Bold').fillColor('#0F172A').text(row.paidText, leftX + 335, y + 2, {
          width: 85,
          align: 'right',
        });
        doc
          .font('Helvetica-Bold')
          .fillColor(row.isDuePending ? '#E11D48' : '#059669')
          .text(row.statusText, leftX + 428, y + 2, {
            width: contentW - 438,
            align: 'right',
          });

        doc.strokeColor('#E2E8F0').lineWidth(0.5).moveTo(leftX, y + 17).lineTo(leftX + contentW, y + 17).stroke();
        y += 22;
      }

      if (payment.remarks) {
        y += 4;
        doc.roundedRect(leftX, y, contentW, 24, 5).fill('#F8FAFC');
        doc
          .fontSize(8)
          .font('Helvetica-Bold')
          .fillColor('#475569')
          .text(`Payment Remarks: `, leftX + 10, y + 8, { continued: true })
          .font('Helvetica')
          .fillColor('#0F172A')
          .text(payment.remarks, { width: contentW - 110, ellipsis: true });
        y += 32;
      } else {
        y += 12;
      }

      // ─── 2-Column Executive Summary: Total Paid vs Next Month Payable ────────
      const sumW = (contentW - cardGap) / 2;
      const sumH = 104;

      // Left Summary Box: Payment & Overdue Status
      doc.roundedRect(leftX, y, sumW, sumH, 8).fill('#ECFEFF');
      doc.roundedRect(leftX, y, sumW, sumH, 8).stroke('#06B6D4');

      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .fillColor('#0E7490')
        .text('PAYMENT & BALANCE SUMMARY', leftX + 12, y + 10);

      doc.fontSize(8.5).font('Helvetica').fillColor('#334155').text('Monthly Package Amount:', leftX + 12, y + 28);
      doc
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(format(packageAmountMinor), leftX + sumW - 112, y + 28, { width: 100, align: 'right' });

      doc.fontSize(8.5).font('Helvetica').fillColor('#334155').text(`Amount Paid (${paidCycleLabel}):`, leftX + 12, y + 46);
      doc
        .fontSize(10.5)
        .font('Helvetica-Bold')
        .fillColor('#059669')
        .text(format(payment.amountReceivedMinor), leftX + sumW - 112, y + 45, {
          width: 100,
          align: 'right',
        });

      doc
        .strokeColor('#A5F3FC')
        .lineWidth(0.8)
        .moveTo(leftX + 12, y + 68)
        .lineTo(leftX + sumW - 12, y + 68)
        .stroke();

      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor(remainingDueMinor > 0 ? '#BE123C' : '#065F46')
        .text('Current Overdue / Due Amount:', leftX + 12, y + 78);
      doc
        .fontSize(10)
        .font('Helvetica-Bold')
        .fillColor(remainingDueMinor > 0 ? '#E11D48' : '#059669')
        .text(
          remainingDueMinor > 0 ? format(remainingDueMinor) : '₹0.00 (Settled)',
          leftX + sumW - 120,
          y + 77,
          { width: 108, align: 'right' }
        );

      // Right Summary Box: Next Month Projected Payable Amount
      const nextCardBg = remainingDueMinor > 0 ? '#FFF1F2' : '#EEF2FF';
      const nextCardBorder = remainingDueMinor > 0 ? '#FDA4AF' : '#818CF8';
      const nextCardTitle = remainingDueMinor > 0 ? '#BE123C' : '#3730A3';

      doc.roundedRect(rightX, y, sumW, sumH, 8).fill(nextCardBg);
      doc.roundedRect(rightX, y, sumW, sumH, 8).stroke(nextCardBorder);

      doc
        .fontSize(8)
        .font('Helvetica-Bold')
        .fillColor(nextCardTitle)
        .text(`NEXT MONTH PAYABLE (${nextMonthLabel.toUpperCase()})`, rightX + 12, y + 10);

      doc
        .fontSize(8.5)
        .font('Helvetica')
        .fillColor('#334155')
        .text(`Next Month Package (${nextMonthLabel}):`, rightX + 12, y + 28);
      doc
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(format(packageAmountMinor), rightX + sumW - 112, y + 28, { width: 100, align: 'right' });

      doc
        .fontSize(8.5)
        .font('Helvetica')
        .fillColor(remainingDueMinor > 0 ? '#BE123C' : '#059669')
        .text('Pending / Overdue Due Added:', rightX + 12, y + 46);
      doc
        .font('Helvetica-Bold')
        .fillColor(remainingDueMinor > 0 ? '#E11D48' : '#059669')
        .text(
          remainingDueMinor > 0 ? `+ ${format(remainingDueMinor)}` : '₹0.00 (None)',
          rightX + sumW - 112,
          y + 46,
          { width: 100, align: 'right' }
        );

      doc
        .strokeColor(nextCardBorder)
        .lineWidth(0.8)
        .moveTo(rightX + 12, y + 68)
        .lineTo(rightX + sumW - 12, y + 68)
        .stroke();

      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(
          remainingDueMinor > 0 ? 'Total Next Month (Due + Package):' : 'Next Month Estimated Bill:',
          rightX + 12,
          y + 78
        );
      doc
        .fontSize(11)
        .font('Helvetica-Bold')
        .fillColor(remainingDueMinor > 0 ? '#E11D48' : '#3730A3')
        .text(format(nextMonthPayableMinor), rightX + sumW - 112, y + 76, {
          width: 100,
          align: 'right',
        });

      // ─── Footer ──────────────────────────────────────────────────────────────
      const bottomY = doc.page.height - 90;
      doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(leftX, bottomY).lineTo(leftX + contentW, bottomY).stroke();

      doc
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .fillColor('#0F172A')
        .text(settings.receiptFooter || `Thank you for choosing ${brandName}!`, leftX, bottomY + 10, {
          width: contentW,
          align: 'center',
        });

      doc
        .fontSize(7.5)
        .font('Helvetica')
        .fillColor('#64748B')
        .text(
          `Computer-generated official invoice issued by ${brandName} • Transaction ID: ${payment._id.toString()} • No physical signature required.`,
          leftX,
          bottomY + 25,
          { width: contentW, align: 'center' }
        );

      doc.end();
    });
  }
}

export const receiptService = new ReceiptService();
