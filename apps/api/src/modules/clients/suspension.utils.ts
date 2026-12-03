import { ClientStatus, SuspensionType } from '@cabledesk/shared';
import type { IClient, ISuspension, ISuspensionHistory } from './client.model.js';

export type SuspensionPeriodMatch = Pick<
  ISuspensionHistory,
  'type' | 'reason' | 'from' | 'until' | 'resumedAt'
>;

export function toYearMonthIndex(year: number, month: number): number {
  return year * 12 + month;
}

/**
 * Resolves calendar (year, month, day) in the configured business timezone
 * (defaults to Asia/Kolkata) so UTC server clocks never shift dates across midnight.
 */
export function getDatePartsInTimezone(
  date: Date | string,
  timeZone: string = 'Asia/Kolkata'
): { year: number; month: number; day: number } {
  const d = new Date(date);
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
    const [yStr, mStr, dStr] = formatted.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const day = Number(dStr);
    if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
      return { year, month, day };
    }
  } catch {
    // Fallback to local Date getters if custom timezone string is invalid
  }
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
  };
}

export function dateToYearMonthIndex(
  date: Date | string,
  timeZone: string = 'Asia/Kolkata'
): number {
  const { year, month } = getDatePartsInTimezone(date, timeZone);
  return year * 12 + month;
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
  options?: { forCalendarFuture?: boolean; timeZone?: string }
): SuspensionPeriodMatch | null {
  const targetYm = toYearMonthIndex(year, month);
  const forCalendarFuture = Boolean(options?.forCalendarFuture);
  const tz = options?.timeZone || 'Asia/Kolkata';
  const isCurrentlySuspended =
    client.status === ClientStatus.SUSPENDED_TEMPORARY ||
    client.status === ClientStatus.SUSPENDED_PERMANENT;

  const history = Array.isArray(client.suspensionHistory) ? client.suspensionHistory : [];

  // Search newest entries first so the most recent matching suspension governs
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i];
    if (!entry?.from) continue;

    const startYm = dateToYearMonthIndex(entry.from, tz);

    if (entry.resumedAt) {
      const resumedYm = dateToYearMonthIndex(entry.resumedAt, tz);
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
        targetYm >= dateToYearMonthIndex(entry.until, tz)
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
    const startYm = dateToYearMonthIndex(susp.from, tz);
    if (targetYm >= startYm) {
      if (
        forCalendarFuture &&
        susp.type === SuspensionType.TEMPORARY &&
        susp.until &&
        targetYm >= dateToYearMonthIndex(susp.until, tz)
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
