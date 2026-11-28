/**
 * "耳机回本了吗？" — relates the purchase price to the recorded listening time.
 * This is a playful ratio, NOT depreciation, resale value or return on investment.
 */
import { isoToDay } from '../engine/dates';
import type { PurchaseInfo } from './profiles';

export interface ValueMetrics {
  ownedDays: number | null;
  costPerOwnedDay: number | null;
  costPerHour: number | null;
  costPerMinute: number | null;
  costPerActiveDay: number | null;
  /** Hours needed to reach each target cost/hour. */
  targets: { costPerHour: number; hoursNeeded: number; reached: boolean; remainingHours: number }[];
}

export const DEFAULT_TARGETS = [10, 5, 2, 1, 0.5];

export function valueMetrics(
  purchase: PurchaseInfo | undefined,
  totalSecs: number,
  activeDays: number,
  todayDay: number,
  lastUsedDay: number | null,
  targets = DEFAULT_TARGETS,
): ValueMetrics | null {
  const price = purchase?.price;
  if (price === undefined || !Number.isFinite(price) || price <= 0) return null;
  const hours = totalSecs / 3600;
  let ownedDays: number | null = null;
  if (purchase?.date) {
    const start = isoToDay(purchase.date);
    let end = todayDay;
    if (purchase.inUse === false) {
      end = purchase.retiredDate ? isoToDay(purchase.retiredDate) : lastUsedDay ?? todayDay;
    }
    ownedDays = Number.isFinite(start) ? Math.max(1, end - start + 1) : null;
  }
  return {
    ownedDays,
    costPerOwnedDay: ownedDays ? price / ownedDays : null,
    costPerHour: hours > 0 ? price / hours : null,
    costPerMinute: hours > 0 ? price / (hours * 60) : null,
    costPerActiveDay: activeDays > 0 ? price / activeDays : null,
    targets: targets.map((t) => {
      const need = price / t;
      return { costPerHour: t, hoursNeeded: need, reached: hours >= need, remainingHours: Math.max(0, need - hours) };
    }),
  };
}
