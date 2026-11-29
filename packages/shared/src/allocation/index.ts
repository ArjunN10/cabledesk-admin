import { assertMinorUnit, add, sub } from '../money/index.js';
import { MonthlyDueStatus } from '../enums/index.js';

export interface DueForAllocation {
  id: string;
  year: number;
  month: number;
  billedMinor: number;
  paidMinor: number;
  waivedMinor: number;
}

export interface AllocationDetail {
  dueId: string;
  year: number;
  month: number;
  allocatedMinor: number;
  remainingDueMinor: number;
  statusAfter: MonthlyDueStatus;
}

export interface AllocationPreview {
  /** Pending dues prior to the current month */
  previousPendingMinor: number;
  /** Due for the current month */
  currentMonthDueMinor: number;
  /** Total required to be fully paid up (previousPending + currentMonthDue) */
  totalPayableMinor: number;
  /** Break down of where the payment is applied */
  allocations: AllocationDetail[];
  /** Total amount applied to monthly dues */
  allocatedToDuesMinor: number;
  /** Remaining money credited to client wallet */
  creditedToWalletMinor: number;
  /** Remaining unpaid amount across all dues after allocation */
  remainingPendingMinor: number;
  /** Client's resulting wallet balance */
  walletBalanceAfterMinor: number;
}

export function computeDueOutstanding(due: DueForAllocation): number {
  assertMinorUnit(due.billedMinor, 'billedMinor');
  assertMinorUnit(due.paidMinor, 'paidMinor');
  assertMinorUnit(due.waivedMinor, 'waivedMinor');
  const cleared = add(due.paidMinor, due.waivedMinor);
  return cleared >= due.billedMinor ? 0 : sub(due.billedMinor, cleared);
}

export function determineDueStatus(billedMinor: number, paidMinor: number, waivedMinor: number): MonthlyDueStatus {
  if (waivedMinor >= billedMinor) return MonthlyDueStatus.WAIVED;
  const cleared = paidMinor + waivedMinor;
  if (cleared >= billedMinor) return MonthlyDueStatus.PAID;
  if (paidMinor > 0 || waivedMinor > 0) return MonthlyDueStatus.PARTIAL;
  return MonthlyDueStatus.UNPAID;
}

/**
 * Pure allocation calculation:
 * Allocates amountReceived oldest-first across outstanding dues.
 * Any excess amount is credited to the wallet.
 */
export function calculateAllocation(
  dues: DueForAllocation[],
  amountReceivedMinor: number,
  targetYear: number,
  targetMonth: number,
  currentWalletBalanceMinor: number = 0
): AllocationPreview {
  assertMinorUnit(amountReceivedMinor, 'amountReceivedMinor');
  assertMinorUnit(currentWalletBalanceMinor, 'currentWalletBalanceMinor');

  // Sort dues chronologically (oldest first)
  const sortedDues = [...dues].sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));

  let previousPendingMinor = 0;
  let currentMonthDueMinor = 0;

  for (const due of sortedDues) {
    const outstanding = computeDueOutstanding(due);
    if (due.year < targetYear || (due.year === targetYear && due.month < targetMonth)) {
      previousPendingMinor = add(previousPendingMinor, outstanding);
    } else if (due.year === targetYear && due.month === targetMonth) {
      currentMonthDueMinor = add(currentMonthDueMinor, outstanding);
    }
  }

  const totalPayableMinor = add(previousPendingMinor, currentMonthDueMinor);

  let unallocated = amountReceivedMinor;
  let totalAllocatedToDues = 0;
  const allocations: AllocationDetail[] = [];

  for (const due of sortedDues) {
    const outstanding = computeDueOutstanding(due);
    if (outstanding <= 0) {
      continue;
    }

    if (unallocated > 0) {
      const allocateThis = Math.min(outstanding, unallocated);
      unallocated = sub(unallocated, allocateThis);
      totalAllocatedToDues = add(totalAllocatedToDues, allocateThis);

      const newPaid = add(due.paidMinor, allocateThis);
      const remainingDue = sub(outstanding, allocateThis);
      const statusAfter = determineDueStatus(due.billedMinor, newPaid, due.waivedMinor);

      allocations.push({
        dueId: due.id,
        year: due.year,
        month: due.month,
        allocatedMinor: allocateThis,
        remainingDueMinor: remainingDue,
        statusAfter,
      });
    } else {
      // No more money, due remains outstanding
      allocations.push({
        dueId: due.id,
        year: due.year,
        month: due.month,
        allocatedMinor: 0,
        remainingDueMinor: outstanding,
        statusAfter: determineDueStatus(due.billedMinor, due.paidMinor, due.waivedMinor),
      });
    }
  }

  // Excess money goes to wallet
  const creditedToWalletMinor = unallocated;
  const walletBalanceAfterMinor = add(currentWalletBalanceMinor, creditedToWalletMinor);

  // Compute remaining pending
  let remainingPendingMinor = 0;
  for (const alloc of allocations) {
    remainingPendingMinor = add(remainingPendingMinor, alloc.remainingDueMinor);
  }

  return {
    previousPendingMinor,
    currentMonthDueMinor,
    totalPayableMinor,
    allocations,
    allocatedToDuesMinor: totalAllocatedToDues,
    creditedToWalletMinor,
    remainingPendingMinor,
    walletBalanceAfterMinor,
  };
}

/**
 * Applies existing wallet balance to a newly generated or existing due.
 */
export function applyWalletToDue(
  due: DueForAllocation,
  walletBalanceMinor: number
): {
  appliedMinor: number;
  newPaidMinor: number;
  walletBalanceAfterMinor: number;
  statusAfter: MonthlyDueStatus;
} {
  assertMinorUnit(walletBalanceMinor, 'walletBalanceMinor');
  const outstanding = computeDueOutstanding(due);
  if (outstanding <= 0 || walletBalanceMinor <= 0) {
    return {
      appliedMinor: 0,
      newPaidMinor: due.paidMinor,
      walletBalanceAfterMinor: walletBalanceMinor,
      statusAfter: determineDueStatus(due.billedMinor, due.paidMinor, due.waivedMinor),
    };
  }

  const appliedMinor = Math.min(outstanding, walletBalanceMinor);
  const newPaidMinor = add(due.paidMinor, appliedMinor);
  const walletBalanceAfterMinor = sub(walletBalanceMinor, appliedMinor);
  const statusAfter = determineDueStatus(due.billedMinor, newPaidMinor, due.waivedMinor);

  return {
    appliedMinor,
    newPaidMinor,
    walletBalanceAfterMinor,
    statusAfter,
  };
}
