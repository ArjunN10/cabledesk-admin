'use client';

import React from 'react';
import { format } from '@cabledesk/shared';

export interface MoneyProps {
  amountMinor: number | null | undefined;
  currency?: string;
  className?: string;
  showSign?: boolean;
}

/**
 * Pure resilient minor-unit currency formatter.
 * Guarantees zero crashes: safely handles undefined, null, NaN, floats and negative adjustments.
 */
export function formatMinor(
  amountMinor: number | null | undefined,
  currency: string = 'INR'
): string {
  if (
    amountMinor === undefined ||
    amountMinor === null ||
    typeof amountMinor !== 'number' ||
    isNaN(amountMinor) ||
    !Number.isFinite(amountMinor)
  ) {
    return format(0, currency);
  }

  const safeInt = Math.round(amountMinor);
  if (safeInt < 0) {
    return `-${format(Math.abs(safeInt), currency)}`;
  }
  return format(safeInt, currency);
}

/**
 * Enterprise <Money /> component complying with Section 11 UI specs.
 * Always renders tabular financial numerals, safe fallback on undefined/null,
 * and optional +/- sign indicator.
 */
export function Money({
  amountMinor,
  currency = 'INR',
  className = '',
  showSign = false,
}: MoneyProps) {
  const isPositive = typeof amountMinor === 'number' && amountMinor > 0;
  const formatted = formatMinor(amountMinor, currency);
  const prefix = showSign && isPositive ? '+' : '';

  return (
    <span className={`tabular font-medium ${className}`}>
      {prefix}{formatted}
    </span>
  );
}

