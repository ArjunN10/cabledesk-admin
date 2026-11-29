/**
 * Money utilities — all amounts in minor units (integer pence/paisa/cents).
 * NEVER store or compute with floats. All values MUST be safe integers.
 */

const DEFAULT_DECIMALS = 2;

/**
 * Convert a major-unit amount (e.g., 10.50) to minor units (e.g., 1050).
 * Uses Math.round to avoid floating-point drift.
 */
export function toMinor(majorAmount: number, decimals: number = DEFAULT_DECIMALS): number {
  if (!Number.isFinite(majorAmount)) {
    throw new Error(`toMinor: invalid amount "${majorAmount}"`);
  }
  return Math.round(majorAmount * Math.pow(10, decimals));
}

/**
 * Convert minor-unit amount (e.g., 1050) back to major units (e.g., 10.50).
 */
export function fromMinor(minorAmount: number, decimals: number = DEFAULT_DECIMALS): number {
  assertMinorUnit(minorAmount);
  return minorAmount / Math.pow(10, decimals);
}

/**
 * Add two minor-unit amounts.
 */
export function add(a: number, b: number): number {
  assertMinorUnit(a, 'a');
  assertMinorUnit(b, 'b');
  return a + b;
}

/**
 * Subtract b from a (both minor-unit amounts).
 */
export function sub(a: number, b: number): number {
  assertMinorUnit(a, 'a');
  assertMinorUnit(b, 'b');
  return a - b;
}

/**
 * Format a minor-unit amount as a human-readable currency string.
 */
export function format(
  minorAmount: number,
  currency: string = 'INR',
  locale: string = 'en-IN'
): string {
  assertMinorUnit(minorAmount);
  const major = minorAmount / 100;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
  }).format(major);
}

/**
 * Assert that a value is a valid minor-unit amount:
 * - Must be a safe integer
 * - Must be >= 0
 * Throws if invalid.
 */
export function assertMinorUnit(value: number, field: string = 'value'): void {
  if (!Number.isInteger(value)) {
    throw new Error(
      `Money invariant violation: ${field} must be an integer minor unit, got ${value}`
    );
  }
  if (value < 0) {
    throw new Error(
      `Money invariant violation: ${field} must be >= 0, got ${value}`
    );
  }
  if (!Number.isSafeInteger(value)) {
    throw new Error(
      `Money invariant violation: ${field} exceeds safe integer range, got ${value}`
    );
  }
}
