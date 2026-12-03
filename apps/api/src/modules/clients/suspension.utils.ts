import { ClientStatus, SuspensionType } from '@cabledesk/shared';
import type { IClient, ISuspension, ISuspensionHistory } from './client.model.js';

export type SuspensionPeriodMatch = Pick<
  ISuspensionHistory,
  'type' | 'reason' | 'from' | 'until' | 'resumedAt'
>;

export function toYearMonthIndex(year: number, month: number): number {
  return year * 12 + month;
}

export function dateToYearMonthIndex(date: Date | string): number {
  const d = new Date(date);
  return d.getFullYear() * 12 + (d.getMonth() + 1);
}

/**
 * Finds whether a given (year, month) falls under either an active suspension
 * or a closed historical suspension interval.
 *
 * Interval semantics:
 * - Closed interval (`from` -> `resumedAt`):
 *   Suspended for `[startYm, resumedYm)` so billing pauses starting from `startYm`
 *   and restarts on `resumedYm` (inclusive). If suspended & reactivated in the
 *   very same month (`startYm === resumedYm`), `[startYm, resumedYm)` is empty.
 * - Active/open suspension (`status !== ACTIVE`):
 *   Suspended for `targetYm >= startYm`. When inspecting future calendar months
 *   for a `TEMPORARY` suspension with an explicit `until` date, months on or after
 *   `until` are treated as scheduled upcoming reactivation rather than suspended.
 */
export function findSuspensionForMonth(
  client: Pick<IClient, 'status' | 'suspension' | 'suspensionHistory'>,
  year: number,
  month: number,
  options?: { forCalendarFuture?: boolean }
): SuspensionPeriodMatch | null {
  const targetYm = toYearMonthIndex(year, month);
  const forCalendarFuture = Boolean(options?.forCalendarFuture);
  const isCurrentlySuspended =
    client.status === ClientStatus.SUSPENDED_TEMPORARY ||
    client.status === ClientStatus.SUSPENDED_PERMANENT;

  const history = Array.isArray(client.suspensionHistory) ? client.suspensionHistory : [];

  // Search newest entries first so the most recent matching suspension governs
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i];
    if (!entry?.from) continue;

    const startYm = dateToYearMonthIndex(entry.from);

    if (entry.resumedAt) {
      const resumedYm = dateToYearMonthIndex(entry.resumedAt);
      if (resumedYm > startYm && targetYm >= startYm && targetYm < resumedYm) {
        return {
          type: entry.type,
          reason: entry.reason,
          from: entry.from,
          until: entry.until,
          resumedAt: entry.resumedAt,
        };
      }
      continue;
    }

    // Open history entry only applies if client is currently suspended
    if (isCurrentlySuspended && targetYm >= startYm) {
      if (
        forCalendarFuture &&
        entry.type === SuspensionType.TEMPORARY &&
        entry.until &&
        targetYm >= dateToYearMonthIndex(entry.until)
      ) {
        continue;
      }
      return {
        type: entry.type,
        reason: entry.reason,
        from: entry.from,
        until: entry.until,
      };
    }
  }

  // Fallback for legacy active suspension without suspensionHistory entry
  if (isCurrentlySuspended && client.suspension?.from) {
    const susp: ISuspension = client.suspension;
    const startYm = dateToYearMonthIndex(susp.from);
    if (targetYm >= startYm) {
      if (
        forCalendarFuture &&
        susp.type === SuspensionType.TEMPORARY &&
        susp.until &&
        targetYm >= dateToYearMonthIndex(susp.until)
      ) {
        return null;
      }
      return {
        type: susp.type,
        reason: susp.reason,
        from: susp.from,
        until: susp.until,
      };
    }
  }

  return null;
}
