"use server";

import { revalidatePath, updateTag } from "next/cache";
import { supabaseServer } from "@/lib/supabaseServer";
import { TAGS } from "@/lib/cacheTags";
import { getSettings, mappedWalletId, rememberWallet, resolveCategoryId, categoryError } from "@/lib/settings";
import { getWallets } from "@/lib/data";
import { getBondTrades } from "@/lib/bonds";
import { todayISO } from "@/lib/format";
import {
  GOAL_KEY,
  SCHEDULE_KEY,
  nextCouponDate,
  parseSchedule,
  serializeSchedule,
  type BondSchedule,
  type CouponFreq,
} from "@/lib/bondSchedule";

const digits = (v: FormDataEntryValue | null) =>
  parseInt(String(v ?? "").replace(/\D/g, "") || "0", 10);
const optInt = (v: FormDataEntryValue | null) => {
  const n = parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const units = (v: FormDataEntryValue | null) =>
  parseFloat(String(v ?? "").replace(/[^0-9.]/g, "")) || 0;
const text = (v: FormDataEntryValue | null) => String(v ?? "").trim();

export interface BondState {
  ok?: boolean;
  error?: string;
  nonce?: number;
}

function revalidateBonds() {
  updateTag(TAGS.appSettings);
  revalidatePath("/bonds");
  revalidatePath("/dashboard");
  revalidatePath("/history");
  revalidatePath("/charts");
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The optional schedule block of the Add sheet / schedule sheet; null when nothing was entered. */
function readSchedule(formData: FormData): BondSchedule | null {
  const rawFreq = text(formData.get("coupon_freq"));
  const freq: CouponFreq =
    rawFreq === "monthly" || rawFreq === "quarterly" || rawFreq === "semiannual"
      ? rawFreq
      : "none";
  const next = text(formData.get("next_coupon"));
  const maturityRaw = text(formData.get("maturity"));
  const maturity = ISO.test(maturityRaw) ? maturityRaw : null;
  const hasNext = ISO.test(next);
  if (freq === "none" && !maturity) return null;
  if (freq !== "none" && !hasNext) return null;
  return {
    freq,
    next: hasNext ? next : "",
    day: hasNext ? Number(next.slice(8, 10)) : 1,
    amount: digits(formData.get("coupon_amount")),
    maturity,
  };
}

/**
 * Books one bond trade: the ledger row first, then the `bond_trades` row that points at it.
 * Shared by the Add sheet and by a confirmed coupon reminder, so both write identical rows.
 */
async function bookBondTrade(input: {
  name: string;
  side: "buy" | "sell" | "coupon";
  idr: number;
  units: number;
  occurredOn: string;
  walletId: number;
}): Promise<{ error?: string }> {
  const { name, side, idr, occurredOn, walletId } = input;
  const unitCount = side === "coupon" ? 0 : input.units;
  const key = side === "coupon" ? "cat_bond_coupon" : "cat_bond";
  const categoryId = await resolveCategoryId(key);
  if (categoryId === null) return { error: categoryError(key) };

  const sb = supabaseServer();

  const description =
    side === "buy" ? `Buy ${name}` : side === "sell" ? `Sell ${name}` : `Coupon ${name}`;

  const row =
    side === "buy"
      ? {
          type: "investment" as const,
          source_wallet_id: walletId,
          dest_wallet_id: null,
        }
      : side === "sell"
        ? {
            type: "withdrawal" as const,
            source_wallet_id: null,
            dest_wallet_id: walletId,
          }
        : {
            type: "income" as const,
            source_wallet_id: null,
            dest_wallet_id: walletId,
          };

  const { data: created } = await sb
    .from("transactions")
    .insert({
      occurred_on: occurredOn,
      amount: idr,
      description,
      category_id: categoryId,
      ...row,
    })
    .select("id")
    .maybeSingle();

  const { error } = await sb.from("bond_trades").insert({
    name,
    side,
    units: unitCount,
    idr,
    occurred_on: occurredOn,
    wallet_id: walletId,
    txn_id: created ? Number(created.id) : null,
  });
  if (error) return { error: error.message };
  return {};
}

/**
 * Record a bond buy, sell or coupon.
 *
 * Buy moves principal into the bond bucket (`investment`); sell brings it back out
 * (`withdrawal`); a coupon is plain income and carries no units.
 *
 * The category mapping is resolved before the first write — an unmapped key refuses and
 * writes nothing rather than leaving a trade with no ledger row (ATLAS.md §11).
 */
export async function recordBondTrade(
  _prev: BondState,
  formData: FormData
): Promise<BondState> {
  const name = text(formData.get("name"));
  const rawSide = text(formData.get("side"));
  const side =
    rawSide === "sell" || rawSide === "coupon" ? rawSide : "buy";
  const idr = digits(formData.get("idr"));
  const occurredOn = text(formData.get("occurred_on"));
  const walletId = optInt(formData.get("wallet_id"));
  // Coupons carry no units — the principal did not move.
  const unitCount = side === "coupon" ? 0 : units(formData.get("units"));

  if (!name) return { error: "Enter a bond name." };
  if (idr <= 0) return { error: "Enter an amount." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(occurredOn)) return { error: "Pick a date." };
  if (!walletId) return { error: "Choose a wallet." };

  const booked = await bookBondTrade({
    name,
    side,
    idr,
    units: unitCount,
    occurredOn,
    walletId,
  });
  if (booked.error) return { error: booked.error };
  await rememberWallet("wallet_bond", walletId);

  // A new bond may arrive with its coupon schedule and maturity (all optional).
  if (side === "buy") {
    const schedule = readSchedule(formData);
    if (schedule) {
      const { error } = await supabaseServer()
        .from("app_settings")
        .upsert({ key: SCHEDULE_KEY(name), value: serializeSchedule(schedule) }, { onConflict: "key" });
      if (error) return { error: `Bought, but the schedule was not saved: ${error.message}` };
    }
  }

  revalidateBonds();
  return { ok: true, nonce: Date.now() };
}

/** Delete a trade and the ledger row it booked. */
export async function deleteBondTrade(id: number): Promise<void> {
  const sb = supabaseServer();
  const { data: trade } = await sb
    .from("bond_trades")
    .select("txn_id")
    .eq("id", id)
    .maybeSingle();

  if (trade?.txn_id) {
    await sb.from("transactions").delete().eq("id", trade.txn_id);
  }
  await sb.from("bond_trades").delete().eq("id", id);
  revalidateBonds();
}

// =============================================================================
// Coupon schedule, reminders and the retirement goal (stored in app_settings)
// =============================================================================

/** Replace a bond's schedule from the schedule sheet. Blank everything clears it. */
export async function saveBondSchedule(
  name: string,
  _prev: BondState,
  formData: FormData
): Promise<BondState> {
  const rawFreq = text(formData.get("coupon_freq"));
  if (
    (rawFreq === "monthly" || rawFreq === "quarterly" || rawFreq === "semiannual") &&
    !ISO.test(text(formData.get("next_coupon")))
  ) {
    return { error: "Pick the next coupon date." };
  }
  const schedule = readSchedule(formData);
  const sb = supabaseServer();
  const { error } = schedule
    ? await sb
        .from("app_settings")
        .upsert({ key: SCHEDULE_KEY(name), value: serializeSchedule(schedule) }, { onConflict: "key" })
    : await sb.from("app_settings").delete().eq("key", SCHEDULE_KEY(name));
  if (error) return { error: error.message };
  revalidateBonds();
  return { ok: true, nonce: Date.now() };
}

/**
 * Moves a bond's pending coupon forward by one period, but ONLY if the stored schedule still
 * says `due`: a compare-and-swap on the exact stored value. Whoever advances it first wins, so
 * a second tap, a second tab or a retry finds the date already moved and does nothing — that
 * is what stops a coupon booking twice. Returns the previous raw value to undo with.
 */
async function advanceCoupon(
  name: string,
  due: string
): Promise<{ error: string } | { previous: string }> {
  const sb = supabaseServer();
  const key = SCHEDULE_KEY(name);
  const { data: row } = await sb.from("app_settings").select("value").eq("key", key).maybeSingle();
  const previous = row?.value as string | undefined;
  const schedule = parseSchedule(previous);
  if (!previous || !schedule || schedule.freq === "none" || schedule.next !== due) {
    return { error: "That coupon was already handled." };
  }
  const next: BondSchedule = {
    ...schedule,
    next: nextCouponDate(schedule.next, schedule.freq, schedule.day),
  };
  const { data: updated, error } = await sb
    .from("app_settings")
    .update({ value: serializeSchedule(next) })
    .eq("key", key)
    .eq("value", previous)
    .select("key");
  if (error) return { error: "Could not update the schedule." };
  if (!updated || updated.length === 0) return { error: "That coupon was already handled." };
  return { previous };
}

/** Skip one pending coupon: the date moves on, nothing is booked. */
export async function skipBondCoupon(name: string, due: string): Promise<BondState> {
  const moved = await advanceCoupon(name, due);
  if ("error" in moved) return { error: moved.error };
  revalidateBonds();
  return { ok: true };
}

/**
 * Confirm one pending coupon: the date advances first (see `advanceCoupon`), then the coupon
 * is booked through the same path as an Add-sheet coupon. If booking fails the date is put
 * back, so the reminder returns rather than vanishing.
 */
export async function confirmBondCoupon(
  name: string,
  due: string,
  amount: string
): Promise<BondState> {
  const idr = digits(amount);
  if (idr <= 0) return { error: "Enter the coupon amount." };

  const [settings, wallets, trades] = await Promise.all([
    getSettings(),
    getWallets(),
    getBondTrades(),
  ]);
  const walletId =
    mappedWalletId(settings, wallets, "wallet_bond") ??
    trades.find((t) => t.name === name && t.wallet_id !== null)?.wallet_id ??
    null;
  if (!walletId) {
    return { error: "No wallet to book it into. Record this coupon from Add instead." };
  }
  if (!(await resolveCategoryId("cat_bond_coupon"))) {
    return { error: categoryError("cat_bond_coupon") };
  }

  const moved = await advanceCoupon(name, due);
  if ("error" in moved) return { error: moved.error };

  const today = todayISO();
  const booked = await bookBondTrade({
    name,
    side: "coupon",
    idr,
    units: 0,
    occurredOn: due <= today ? due : today,
    walletId,
  });
  if (booked.error) {
    await supabaseServer()
      .from("app_settings")
      .update({ value: moved.previous })
      .eq("key", SCHEDULE_KEY(name));
    revalidateBonds();
    return { error: booked.error };
  }
  revalidateBonds();
  return { ok: true };
}

/** Save (or, with a blank target, clear) the retirement goal. */
export async function saveBondGoal(_prev: BondState, formData: FormData): Promise<BondState> {
  const sb = supabaseServer();
  const target = digits(formData.get("target"));
  const year = parseInt(String(formData.get("year") ?? ""), 10);
  if (target <= 0) {
    const { error } = await sb.from("app_settings").delete().eq("key", GOAL_KEY);
    if (error) return { error: error.message };
  } else {
    const thisYear = new Date().getFullYear();
    if (!Number.isFinite(year) || year < thisYear || year > thisYear + 80) {
      return { error: "Pick a target year from this year on." };
    }
    const { error } = await sb
      .from("app_settings")
      .upsert({ key: GOAL_KEY, value: JSON.stringify({ target, year }) }, { onConflict: "key" });
    if (error) return { error: error.message };
  }
  revalidateBonds();
  return { ok: true, nonce: Date.now() };
}
