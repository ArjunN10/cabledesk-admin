import { format } from '../money/index.js';
import { ServiceType } from '../enums/index.js';

// ─── ID Generation ────────────────────────────────────────────────────────────

/**
 * Generate a cryptographically random UUID v4.
 */
export function generateId(): string {
  return crypto.randomUUID();
}

// ─── String Utilities ─────────────────────────────────────────────────────────

/**
 * Convert a string to a URL-safe slug.
 * e.g., "Hello World!" → "hello-world"
 */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// ─── Date Utilities ───────────────────────────────────────────────────────────

/**
 * Format a Date (or ISO string) to a human-readable date string.
 * Default: 'en-IN' locale, full date format.
 */
export function formatDate(
  date: Date | string,
  locale: string = 'en-IN',
  options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }
): string {
  if (typeof date === 'string') {
    const parsed = new Date(date);
    if (isNaN(parsed.getTime())) {
      return date; // Return custom string as-is (e.g., '10th of this month', 'Immediate')
    }
    return new Intl.DateTimeFormat(locale, options).format(parsed);
  }
  if (date instanceof Date && !isNaN(date.getTime())) {
    return new Intl.DateTimeFormat(locale, options).format(date);
  }
  return String(date);
}

/**
 * Get the current UTC month as a string in YYYY-MM format.
 * Used for monthly due key generation.
 */
export function currentMonthKey(): string {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

/**
 * Parse a YYYY-MM month key to a Date (1st of that month, UTC).
 */
export function parseMonthKey(key: string): Date {
  const [year, month] = key.split('-');
  if (!year || !month) throw new Error(`Invalid month key: ${key}`);
  return new Date(Date.UTC(parseInt(year, 10), parseInt(month, 10) - 1, 1));
}

// ─── WhatsApp Receipt Link Generator ──────────────────────────────────────────

export interface WhatsAppReceiptParams {
  businessName: string;
  receiptNo: string;
  date: Date | string;
  clientName: string;
  clientCode: string;
  phone: string;
  address?: string;
  amountMinor: number;
  packageAmountMinor?: number;
  paymentMethod: string;
  referenceNo?: string;
  periodText?: string;
  walletBalanceMinor?: number;
  outstandingBalanceMinor?: number;
  nextMonthLabel?: string;
  nextMonthPayableMinor?: number;
  collectorName?: string;
  footerNote?: string;
}

export function generateWhatsAppReceiptUrl(params: WhatsAppReceiptParams): string {
  const cleanPhone = params.phone.replace(/\D/g, '');
  const targetPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
  const brandTitle =
    !params.businessName.trim() || params.businessName.trim() === 'CableDesk CRM'
      ? 'Digital Cable Vision'
      : params.businessName.trim();

  const lines = [
    `🧾 *${brandTitle} — Payment Invoice*`,
    `----------------------------------------`,
    `*Invoice / Receipt No:* ${params.receiptNo}`,
    `*Date Paid:* ${formatDate(params.date)}`,
    `*Client:* ${params.clientName} (${params.clientCode})`,
    params.address ? `*Address:* ${params.address}` : undefined,
    params.packageAmountMinor !== undefined
      ? `*Package Amount:* ${format(params.packageAmountMinor)}/mo`
      : undefined,
    params.periodText ? `*Paid For:* ${params.periodText}` : undefined,
    `*Amount Paid:* ${format(params.amountMinor)}`,
    `*Payment Method:* ${params.paymentMethod}${params.referenceNo ? ` (Ref: ${params.referenceNo})` : ''}`,
    params.collectorName ? `*Collected By:* ${params.collectorName}` : undefined,
    params.outstandingBalanceMinor !== undefined
      ? `*Pending / Overdue Due:* ${
          params.outstandingBalanceMinor > 0 ? format(params.outstandingBalanceMinor) : '₹0.00 (Settled)'
        }`
      : undefined,
    params.nextMonthPayableMinor !== undefined
      ? `*Next Month (${params.nextMonthLabel || 'Upcoming'}) Payable:* ${format(params.nextMonthPayableMinor)}`
      : undefined,
    `----------------------------------------`,
    params.footerNote || 'Thank you for choosing Digital Cable Vision!',
  ];

  const text = lines.filter((l): l is string => Boolean(l)).join('\n');
  return `https://wa.me/${targetPhone}?text=${encodeURIComponent(text)}`;
}

// ─── WhatsApp Reminder Template & URL Generator ────────────────────────────────

export interface ReminderTemplatesConfig {
  whatsapp?: string; // Unified / general fallback
  whatsappCable?: string; // Dedicated Cable TV template
  whatsappInternet?: string; // Dedicated Broadband Internet template
  whatsappBoth?: string; // Dedicated Combo Bundle template
  sms?: string;
  email?: string;
}

export const DEFAULT_WHATSAPP_CABLE_TEMPLATE =
  'Dear {clientName} (ID: {clientCode}), your Cable TV subscription ({provider}, STB MAC: {macId}) has a pending balance of {amount}. Due date: {dueDate}. Please pay to avoid television signal disconnection. Regards, {businessName}.';

export const DEFAULT_WHATSAPP_INTERNET_TEMPLATE =
  'Dear {clientName} (ID: {clientCode}), your Broadband Internet connection ({provider}) has an outstanding balance of {amount}. Due date: {dueDate}. Please pay to prevent high-speed internet service interruption. Regards, {businessName}.';

export const DEFAULT_WHATSAPP_BOTH_TEMPLATE =
  'Dear {clientName} (ID: {clientCode}), your Combo Bundle (Cable TV & Broadband - STB MAC: {macId}, {provider}) has an outstanding balance of {amount}. Due date: {dueDate}. Please pay to continue uninterrupted TV channels & high-speed internet. Regards, {businessName}.';

export const DEFAULT_WHATSAPP_REMINDER_TEMPLATE = DEFAULT_WHATSAPP_CABLE_TEMPLATE;

/**
 * Resolves the most specific WhatsApp template based on client service type.
 * Automatically identifies Cable TV, Broadband Internet, or Combo Bundle.
 */
export function resolveReminderTemplate(
  templates?: ReminderTemplatesConfig,
  serviceType?: string,
  hasMacId?: boolean
): string {
  const normService = (serviceType || '').toUpperCase().trim();
  const isBoth = normService === ServiceType.BOTH_BUNDLE || normService === 'BOTH' || normService === 'BOTH_BUNDLE';
  const isInternet = !isBoth && (normService === ServiceType.INTERNET || normService === 'INTERNET' || normService === 'BROADBAND');

  if (!templates) {
    if (isBoth) return DEFAULT_WHATSAPP_BOTH_TEMPLATE;
    if (isInternet) return DEFAULT_WHATSAPP_INTERNET_TEMPLATE;
    return DEFAULT_WHATSAPP_CABLE_TEMPLATE;
  }

  // 1. Both Bundle
  if (isBoth) {
    if (templates.whatsappBoth && templates.whatsappBoth.trim().length > 0) {
      return templates.whatsappBoth;
    }
    if (templates.whatsapp && templates.whatsapp.trim().length > 0) {
      return templates.whatsapp;
    }
    return DEFAULT_WHATSAPP_BOTH_TEMPLATE;
  }

  // 2. Internet
  if (isInternet) {
    if (templates.whatsappInternet && templates.whatsappInternet.trim().length > 0) {
      return templates.whatsappInternet;
    }
    if (templates.whatsapp && templates.whatsapp.trim().length > 0) {
      return templates.whatsapp;
    }
    return DEFAULT_WHATSAPP_INTERNET_TEMPLATE;
  }

  // 3. Cable TV (default or when hasMacId / serviceType === CABLE_TV)
  if (templates.whatsappCable && templates.whatsappCable.trim().length > 0) {
    return templates.whatsappCable;
  }
  if (templates.whatsapp && templates.whatsapp.trim().length > 0) {
    return templates.whatsapp;
  }
  return DEFAULT_WHATSAPP_CABLE_TEMPLATE;
}

export interface WhatsAppReminderParams {
  template?: string;
  templates?: ReminderTemplatesConfig; // Optional full config for automatic service resolution
  phone: string;
  clientName: string;
  clientCode?: string;
  macId?: string;
  amountMinor: number;
  monthlyAmountMinor?: number;
  dueDate?: Date | string;
  month?: string;
  serviceType?: string;
  providerName?: string;
  address?: string;
  businessName?: string;
}

/**
 * Replace template placeholders with client values dynamically.
 * Automatically detects service type (Cable TV / Internet / Both) if full templates config is provided.
 * Tolerates variations like {name}, {clientName}, {macId}, {MACID}, etc.
 */
export function renderWhatsAppReminderMessage(params: WhatsAppReminderParams): string {
  let template = params.template;
  if (!template || template.trim().length === 0) {
    template = resolveReminderTemplate(params.templates, params.serviceType, Boolean(params.macId));
  }

  const now = new Date();
  const currentMonthName = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(now);
  const formattedDueDate = params.dueDate
    ? formatDate(params.dueDate)
    : `${now.getDate()}th of this month`;

  const formattedAmount = format(params.amountMinor);
  const formattedTariff =
    params.monthlyAmountMinor !== undefined ? format(params.monthlyAmountMinor) : formattedAmount;

  // Key mappings supporting case and alias variations
  const replacements: Record<string, string> = {
    // Client Name
    clientname: params.clientName,
    name: params.clientName,
    client: params.clientName,
    subscriber: params.clientName,

    // Client Code / ID
    clientcode: params.clientCode || 'N/A',
    code: params.clientCode || 'N/A',
    id: params.clientCode || 'N/A',

    // MAC ID / Hardware
    macid: params.macId || 'N/A',
    mac: params.macId || 'N/A',
    boxid: params.macId || 'N/A',
    stb: params.macId || 'N/A',

    // Amount / Dues
    amount: formattedAmount,
    balance: formattedAmount,
    dueamount: formattedAmount,
    totaldue: formattedAmount,
    due: formattedAmount,

    // Tariff / Recurring
    monthlytariff: formattedTariff,
    tariff: formattedTariff,
    planrate: formattedTariff,

    // Service & Provider
    service: params.serviceType || 'Cable TV',
    servicetype: params.serviceType || 'Cable TV',
    provider: params.providerName || 'Asianet',
    providername: params.providerName || 'Asianet',

    // Address & Contact
    address: params.address || '',
    phone: params.phone,
    mobile: params.phone,

    // Dates & Business
    duedate: formattedDueDate,
    month: params.month || currentMonthName,
    businessname: params.businessName || 'CableDesk CRM',
  };

  // Replace all {key} regardless of case
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string): string => {
    const normalizedKey = key.toLowerCase();
    if (normalizedKey in replacements) {
      return replacements[normalizedKey] ?? match;
    }
    return match; // Keep unchanged if unrecognized
  });
}

/**
 * Builds a direct wa.me link with encoded personalized reminder text.
 */
export function generateWhatsAppReminderUrl(params: WhatsAppReminderParams): string {
  const cleanPhone = params.phone.replace(/\D/g, '');
  const targetPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
  const message = renderWhatsAppReminderMessage(params);
  return `https://wa.me/${targetPhone}?text=${encodeURIComponent(message)}`;
}

