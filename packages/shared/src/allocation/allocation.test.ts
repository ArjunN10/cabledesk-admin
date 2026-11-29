import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  calculateAllocation,
  applyWalletToDue,
  type DueForAllocation,
} from './index.js';
import { MonthlyDueStatus } from '../enums/index.js';

describe('Allocation Engine — Section 6.4 Worked Examples', () => {
  const PKG_MINOR = 50000; // ₹500.00

  it('Example 1: Jan bill 500, pay 500 -> Jan PAID', () => {
    const dues: DueForAllocation[] = [
      { id: 'due-jan', year: 2026, month: 1, billedMinor: PKG_MINOR, paidMinor: 0, waivedMinor: 0 },
    ];

    const result = calculateAllocation(dues, PKG_MINOR, 2026, 1, 0);

    expect(result.previousPendingMinor).toBe(0);
    expect(result.currentMonthDueMinor).toBe(PKG_MINOR);
    expect(result.totalPayableMinor).toBe(PKG_MINOR);
    expect(result.allocatedToDuesMinor).toBe(PKG_MINOR);
    expect(result.creditedToWalletMinor).toBe(0);
    expect(result.remainingPendingMinor).toBe(0);
    expect(result.allocations[0]!.statusAfter).toBe(MonthlyDueStatus.PAID);
    expect(result.allocations[0]!.remainingDueMinor).toBe(0);
  });

  it('Example 2: Jan bill 500, pay 400 -> Jan PARTIAL (100 pending)', () => {
    const dues: DueForAllocation[] = [
      { id: 'due-jan', year: 2026, month: 1, billedMinor: PKG_MINOR, paidMinor: 0, waivedMinor: 0 },
    ];

    const result = calculateAllocation(dues, 40000, 2026, 1, 0);

    expect(result.allocatedToDuesMinor).toBe(40000);
    expect(result.creditedToWalletMinor).toBe(0);
    expect(result.remainingPendingMinor).toBe(10000);
    expect(result.allocations[0]!.statusAfter).toBe(MonthlyDueStatus.PARTIAL);
    expect(result.allocations[0]!.remainingDueMinor).toBe(10000);
  });

  it('Example 3a: Feb collection with Jan 100 pending, Feb bill 500 (totalPayable 600) -> Pay 600 clears both', () => {
    const dues: DueForAllocation[] = [
      { id: 'due-jan', year: 2026, month: 1, billedMinor: PKG_MINOR, paidMinor: 40000, waivedMinor: 0 },
      { id: 'due-feb', year: 2026, month: 2, billedMinor: PKG_MINOR, paidMinor: 0, waivedMinor: 0 },
    ];

    const result = calculateAllocation(dues, 60000, 2026, 2, 0);

    expect(result.previousPendingMinor).toBe(10000);
    expect(result.currentMonthDueMinor).toBe(50000);
    expect(result.totalPayableMinor).toBe(60000);
    expect(result.allocatedToDuesMinor).toBe(60000);
    expect(result.creditedToWalletMinor).toBe(0);
    expect(result.remainingPendingMinor).toBe(0);

    // Jan cleared
    expect(result.allocations[0]!.allocatedMinor).toBe(10000);
    expect(result.allocations[0]!.statusAfter).toBe(MonthlyDueStatus.PAID);

    // Feb cleared
    expect(result.allocations[1]!.allocatedMinor).toBe(50000);
    expect(result.allocations[1]!.statusAfter).toBe(MonthlyDueStatus.PAID);
  });

  it('Example 3b: Feb collection with Jan 100 pending, Feb bill 500 -> Pay 700 clears both, 100 to wallet', () => {
    const dues: DueForAllocation[] = [
      { id: 'due-jan', year: 2026, month: 1, billedMinor: PKG_MINOR, paidMinor: 40000, waivedMinor: 0 },
      { id: 'due-feb', year: 2026, month: 2, billedMinor: PKG_MINOR, paidMinor: 0, waivedMinor: 0 },
    ];

    const result = calculateAllocation(dues, 70000, 2026, 2, 0);

    expect(result.previousPendingMinor).toBe(10000);
    expect(result.currentMonthDueMinor).toBe(50000);
    expect(result.totalPayableMinor).toBe(60000);
    expect(result.allocatedToDuesMinor).toBe(60000);
    expect(result.creditedToWalletMinor).toBe(10000); // 100 to wallet
    expect(result.remainingPendingMinor).toBe(0);
    expect(result.walletBalanceAfterMinor).toBe(10000);
  });

  it('Example 3c: Feb collection with Jan 100 pending, Feb bill 500 -> Pay 450 clears Jan 100, Feb paid 350, Feb pending 150', () => {
    const dues: DueForAllocation[] = [
      { id: 'due-jan', year: 2026, month: 1, billedMinor: PKG_MINOR, paidMinor: 40000, waivedMinor: 0 },
      { id: 'due-feb', year: 2026, month: 2, billedMinor: PKG_MINOR, paidMinor: 0, waivedMinor: 0 },
    ];

    const result = calculateAllocation(dues, 45000, 2026, 2, 0);

    expect(result.allocatedToDuesMinor).toBe(45000);
    expect(result.creditedToWalletMinor).toBe(0);
    expect(result.remainingPendingMinor).toBe(15000);

    // Jan cleared with 100
    expect(result.allocations[0]!.allocatedMinor).toBe(10000);
    expect(result.allocations[0]!.statusAfter).toBe(MonthlyDueStatus.PAID);

    // Feb got 350, remaining 150, status PARTIAL
    expect(result.allocations[1]!.allocatedMinor).toBe(35000);
    expect(result.allocations[1]!.remainingDueMinor).toBe(15000);
    expect(result.allocations[1]!.statusAfter).toBe(MonthlyDueStatus.PARTIAL);
  });

  it('Example 4: Client with wallet 200 and a new bill of 500 with autoApplyWallet -> due becomes 300, wallet 0', () => {
    const due: DueForAllocation = {
      id: 'due-new',
      year: 2026,
      month: 3,
      billedMinor: 50000,
      paidMinor: 0,
      waivedMinor: 0,
    };

    const result = applyWalletToDue(due, 20000);

    expect(result.appliedMinor).toBe(20000);
    expect(result.newPaidMinor).toBe(20000);
    expect(result.walletBalanceAfterMinor).toBe(0);
    expect(result.statusAfter).toBe(MonthlyDueStatus.PARTIAL);
  });

  it('Example 5: Client created with package 500 and advance 1,200 -> first due 500 paid, 700 to wallet', () => {
    const dues: DueForAllocation[] = [
      { id: 'due-first', year: 2026, month: 1, billedMinor: 50000, paidMinor: 0, waivedMinor: 0 },
    ];

    const result = calculateAllocation(dues, 120000, 2026, 1, 0);

    expect(result.allocatedToDuesMinor).toBe(50000);
    expect(result.creditedToWalletMinor).toBe(70000);
    expect(result.walletBalanceAfterMinor).toBe(70000);
    expect(result.allocations[0]!.statusAfter).toBe(MonthlyDueStatus.PAID);
  });
});

describe('Property-Based Invariants (fast-check)', () => {
  it('Property: allocatedToDues + creditedToWallet === amountReceived', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }), // amountReceived
        fc.integer({ min: 0, max: 500_000 }),   // initial wallet
        fc.array(
          fc.record({
            id: fc.uuid(),
            year: fc.constant(2026),
            month: fc.integer({ min: 1, max: 12 }),
            billedMinor: fc.integer({ min: 1000, max: 100_000 }),
            paidMinor: fc.constant(0),
            waivedMinor: fc.constant(0),
          }),
          { minLength: 0, maxLength: 6 }
        ),
        (amountReceived, initialWallet, dues) => {
          const result = calculateAllocation(dues, amountReceived, 2026, 6, initialWallet);

          // Invariant 1: Total allocated + wallet credit must equal amount received exactly
          expect(result.allocatedToDuesMinor + result.creditedToWalletMinor).toBe(amountReceived);

          // Invariant 2: Wallet balance is never negative
          expect(result.walletBalanceAfterMinor).toBeGreaterThanOrEqual(0);

          // Invariant 3: No due is ever overpaid
          for (const alloc of result.allocations) {
            const originalDue = dues.find((d) => d.id === alloc.dueId)!;
            expect(originalDue.paidMinor + alloc.allocatedMinor).toBeLessThanOrEqual(originalDue.billedMinor);
          }
        }
      )
    );
  });
});
