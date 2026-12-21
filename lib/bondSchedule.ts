// Coupon schedules and the retirement goal for Bonds. Pure: the server actions, the pages and
// the Add sheet share it.
//
// Both live in `app_settings` (key/value), so no migration is needed:
//
//   bond_sched:<NAME>   JSON  { freq, next, day, amount, maturity }   one per bond
//   bond_goal           JSON  { target, year }                        the retirement goal
//
// Nothing here books anything. A reminder only becomes a coupon when the user confirms it.

export type CouponFreq = "none" | "monthly" | "quarterly" | "semiannual";

export interface BondSchedule {
  freq: CouponFreq;
  /** The next coupon date still to be confirmed or skipped (YYYY-MM-DD). Unused when `freq` is none. */
  next: string;
  /** Day of the month the coupon aims for, so the 31st survives a short month. */
  day: number;
  /** Expected coupon amount in rupiah; 0 = unknown (the last coupon recorded is used). */
  amount: number;
  maturity: string | null;
}

export const SCHEDULE_PREFIX = "bond_sched:";
export const SCHEDULE_KEY = (name: string) => `${SCHEDULE_PREFIX}${name}`;
export const GOAL_KEY = "bond_goal";

export const FREQ_LABEL: Record<CouponFreq, string> = {
  none: "No coupon schedule",
  monthly: "Monthly",
  quarterly: "Quarterly",
  semiannual: "Every 6 months",
};

const FREQ_MONTHS: Record<Exclude<CouponFreq, "none">, number> = {
  monthly: 1,
  quarterly: 3,
  semiannual: 6,
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function parseSchedule(raw: string | undefined | null): BondSchedule | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<BondSchedule>;
    const freq: CouponFreq =
      v.freq === "monthly" || v.freq === "quarterly" || v.freq === "semiannual"
        ? v.freq
        : "none";
    const next = typeof v.next === "string" && ISO.test(v.next) ? v.next : "";
    const maturity =
      typeof v.maturity === "string" && ISO.test(v.maturity) ? v.maturity : null;
    if (freq !== "none" && !next) return null;
    return {
      freq,
      next,
      day: Number(v.day) > 0 ? Number(v.day) : next ? Number(next.slice(8, 10)) : 1,
      amount: Number(v.amount) > 0 ? Math.round(Number(v.amount)) : 0,
      maturity,
    };
  } catch {
    return null;
  }
}

export function serializeSchedule(s: BondSchedule): string {
  return JSON.stringify({
    freq: s.freq,
    next: s.next,
    day: s.day,
    amount: s.amount,
    maturity: s.maturity,
  });
}

/** The coupon after `from`: `months` later, aiming for `day`, clamped to a short month's end. */
export function nextCouponDate(from: string, freq: CouponFreq, day: number): string {
  if (freq === "none") return from;
  const months = FREQ_MONTHS[freq];
  const [y, m] = from.split("-").map(Number);
  // `m` is 1-based; as a 0-based index it already names next month, so add months - 1 more.
  const target = m - 1 + months;
  const lastDay = new Date(Date.UTC(y, target + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, target, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

/** The pending coupon date, or null when there is no schedule, or it ran past maturity. */
export function pendingCoupon(s: BondSchedule | null | undefined): string | null {
  if (!s || s.freq === "none" || !s.next) return null;
  if (s.maturity && s.next > s.maturity) return null;
  return s.next;
}

// -----------------------------------------------------------------------------
// Retirement goal
// -----------------------------------------------------------------------------

export interface BondGoal {
  target: number;
  year: number;
}

export function parseGoal(raw: string | undefined | null): BondGoal | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<BondGoal>;
    const target = Math.round(Number(v.target));
    const year = Math.round(Number(v.year));
    return target > 0 && year >= 2000 && year <= 2200 ? { target, year } : null;
  } catch {
    return null;
  }
}

export interface GoalProgress {
  /** 0..1, capped. */
  fraction: number;
  remaining: number;
  /** Months left including this one, through December of the target year. */
  months: number;
  /** An estimate: what is left, split evenly over the months left. No returns assumed. */
  monthlyNeeded: number | null;
  reached: boolean;
}

export function goalProgress(
  goal: BondGoal,
  invested: number,
  now: { year: number; month: number }
): GoalProgress {
  const remaining = Math.max(0, goal.target - invested);
  const months = (goal.year - now.year) * 12 + (12 - now.month) + 1;
  return {
    fraction: Math.min(1, invested / goal.target),
    remaining,
    months,
    monthlyNeeded: remaining === 0 || months <= 0 ? null : Math.ceil(remaining / months),
    reached: remaining === 0,
  };
}
