import "server-only";

import { cache } from "react";
import { unstable_cache, updateTag } from "next/cache";
import { supabaseServer, isMissingTable } from "./supabaseServer";
import { TAGS } from "./cacheTags";
import { findByName } from "./automaticCategories";
import { getCategories, getWallets } from "./data";
import type { Category, CategoryKind, Wallet } from "./types";

/**
 * The single point where the app decides which category an automated transaction uses.
 *
 * NO CATEGORY NAME MAY APPEAR ANYWHERE ELSE IN THE CODEBASE (ATLAS.md §14.14) — not in an
 * action, not in a page, not in a migration. Everything resolves through `app_settings` by id.
 * The names below are used once, for a key with no mapping: a category of that name and kind
 * is reused, otherwise created. An existing mapping is never changed.
 */

export interface CategorySetting {
  key: string;
  label: string;
  kind: CategoryKind;
  /** Used only when the key is unmapped: the category to reuse, or create, on first use. */
  name: string;
}

export const CATEGORY_SETTINGS: CategorySetting[] = [
  { key: "cat_loan", label: "Loan collection", kind: "income", name: "Loan Repayment" },
  { key: "cat_stock", label: "Stock holding", kind: "investment", name: "Stock" },
  { key: "cat_stock_profit", label: "Stock realized profit", kind: "income", name: "Trading Profit" },
  { key: "cat_stock_loss", label: "Stock realized loss", kind: "expense", name: "Realized Loss" },
  { key: "cat_stock_dividend", label: "Stock dividend", kind: "income", name: "Dividend" },
  { key: "cat_bond", label: "Bond holding", kind: "investment", name: "Bonds" },
  { key: "cat_bond_coupon", label: "Bond coupon", kind: "income", name: "Bond Coupon" },
  { key: "cat_forex", label: "Forex holding", kind: "investment", name: "Forex" },
  { key: "cat_forex_profit", label: "Forex realized profit", kind: "income", name: "Forex Profit" },
  { key: "cat_forex_loss", label: "Forex realized loss", kind: "expense", name: "Forex Loss" },
  { key: "cat_crypto", label: "Crypto holding", kind: "investment", name: "Crypto" },
  { key: "cat_crypto_profit", label: "Crypto realized profit", kind: "income", name: "Crypto Profit" },
  { key: "cat_crypto_loss", label: "Crypto realized loss", kind: "expense", name: "Crypto Loss" },
  { key: "cat_etf", label: "ETF holding", kind: "investment", name: "ETF" },
  { key: "cat_etf_profit", label: "ETF realized profit", kind: "income", name: "ETF Profit" },
  { key: "cat_etf_loss", label: "ETF realized loss", kind: "expense", name: "ETF Loss" },
  { key: "cat_etf_fee", label: "ETF conversion fee", kind: "expense", name: "ETF Fee" },
  { key: "cat_etf_tax", label: "ETF tax", kind: "expense", name: "Tax" },
  { key: "cat_admin_fee", label: "Transfer admin fee", kind: "expense", name: "Admin Fee" },
  { key: "cat_card_interest", label: "Credit card interest", kind: "expense", name: "Card Interest" },
  { key: "cat_card_fee", label: "Credit card fee", kind: "expense", name: "Card Fee" },
];

/** Where each trade form remembers the wallet it last used. */
export type WalletKey = "wallet_stock" | "wallet_bond" | "wallet_crypto" | "wallet_etf";

// =============================================================================
// Read
// =============================================================================

// Cached across requests (settings change only through the settings actions, which flush the
// tag) and deduped per request. The inner fetcher throws on a missing table — thrown results
// are never cached, so a fresh DB isn't stuck with a cached {} once migrated. Note that
// getOpeningMonth's render-time self-heal upsert cannot flush this tag (revalidateTag is
// forbidden during render); that's safe because its fallback derivation is deterministic.
const fetchSettings = unstable_cache(
  async (): Promise<Record<string, string>> => {
    const sb = supabaseServer();
    const { data, error } = await sb.from("app_settings").select("key, value");
    if (error) throw error;
    const settings: Record<string, string> = {};
    for (const row of (data ?? []) as { key: string; value: string | null }[]) {
      if (row.value != null) settings[row.key] = row.value;
    }
    return settings;
  },
  ["all-app-settings"],
  { tags: [TAGS.appSettings] }
);

export const getSettings = cache(async (): Promise<Record<string, string>> => {
  try {
    return await fetchSettings();
  } catch (error) {
    if (isMissingTable(error as { code?: string })) return {};
    throw error;
  }
});

export async function getSetting(key: string): Promise<string | null> {
  const settings = await getSettings();
  return settings[key] ?? null;
}

/**
 * Pure read path — no writes, no guessing.
 *
 * Returns null when the key is unmapped OR when the mapped id points at a category that no
 * longer exists. A stale id from a deleted category counts as unmapped.
 */
export function mappedCategoryId(
  settings: Record<string, string>,
  categories: Category[],
  key: string
): number | null {
  const raw = settings[key];
  if (!raw) return null;
  const id = parseInt(raw, 10);
  if (!Number.isFinite(id)) return null;
  return categories.some((c) => c.id === id) ? id : null;
}

export function mappedWalletId(
  settings: Record<string, string>,
  wallets: Wallet[],
  key: string
): number | null {
  const raw = settings[key];
  if (!raw) return null;
  const id = parseInt(raw, 10);
  if (!Number.isFinite(id)) return null;
  return wallets.some((w) => w.id === id) ? id : null;
}

/**
 * The expense/income/investment category of this kind and name, reused if it exists and
 * created at the end of its tab if it doesn't. Server actions only (it flushes a cache tag).
 * Reads the table directly, so a category made earlier in the same request is found.
 */
export async function ensureCategory(
  kind: CategoryKind,
  name: string
): Promise<number | null> {
  const sb = supabaseServer();
  const { data, error } = await sb
    .from("categories")
    .select("id, name, kind, sort_order")
    .eq("kind", kind);
  if (error) return null;
  const rows = (data ?? []) as Pick<Category, "id" | "name" | "kind" | "sort_order">[];

  const existing = findByName(rows, kind, name);
  if (existing) return Number(existing.id);

  const { data: created } = await sb
    .from("categories")
    .insert({
      name,
      kind,
      sort_order: Math.max(-1, ...rows.map((c) => Number(c.sort_order))) + 1,
    })
    .select("id")
    .maybeSingle();
  if (!created) return null;
  updateTag(TAGS.categories);
  return Number(created.id);
}

/**
 * Write path — used inside server actions. An existing mapping is returned untouched; a
 * missing one is filled with the key's default category and saved, so the action goes ahead.
 * Null only when the database refused, and the caller then writes nothing.
 */
export async function resolveCategoryId(key: string): Promise<number | null> {
  const [settings, categories] = await Promise.all([
    getSettings(),
    getCategories(true),
  ]);
  const mapped = mappedCategoryId(settings, categories, key);
  if (mapped !== null) return mapped;

  const setting = CATEGORY_SETTINGS.find((s) => s.key === key);
  if (!setting) return null;
  const id = await ensureCategory(setting.kind, setting.name);
  if (id === null) return null;
  await remember(key, id);
  return id;
}

/** Keep the wallet a trade was just booked with, to preselect it next time. */
export async function rememberWallet(key: WalletKey, walletId: number): Promise<void> {
  await remember(key, walletId);
}

/** A convenience write: it must never fail the action it rides along with. */
async function remember(key: string, id: number): Promise<void> {
  try {
    await saveSettings({ [key]: String(id) });
    updateTag(TAGS.appSettings);
  } catch (error) {
    console.error(`Could not save the ${key} setting`, error);
  }
}

/** The standard refusal copy, for when a category could be neither found nor created. */
export function categoryError(key: string): string {
  const label = CATEGORY_SETTINGS.find((s) => s.key === key)?.label ?? key;
  return `Could not set up the category for "${label}". Nothing was saved, try again.`;
}

// =============================================================================
// Write
// =============================================================================

/**
 * Persist a set of key/value settings.
 *
 * A BLANK VALUE DELETES THE ROW rather than being filtered out — otherwise a mapping is
 * impossible to clear once set, and the Settings page's "— not set —" option is a lie.
 */
export async function saveSettings(
  entries: Record<string, string>
): Promise<void> {
  const sb = supabaseServer();

  const upserts: { key: string; value: string }[] = [];
  const deletes: string[] = [];

  for (const [key, value] of Object.entries(entries)) {
    const trimmed = String(value ?? "").trim();
    if (trimmed) upserts.push({ key, value: trimmed });
    else deletes.push(key);
  }

  if (upserts.length > 0) {
    const { error } = await sb
      .from("app_settings")
      .upsert(upserts, { onConflict: "key" });
    if (error) throw new Error(error.message);
  }

  if (deletes.length > 0) {
    const { error } = await sb.from("app_settings").delete().in("key", deletes);
    if (error) throw new Error(error.message);
  }
}
