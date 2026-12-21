"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabaseServer";
import { SESSION_COOKIE } from "@/lib/auth";
import { ALL_TAGS, TAGS } from "@/lib/cacheTags";
import { saveSettings } from "@/lib/settings";
import { ADJUSTMENT_NOTE } from "@/lib/adjustment";
import { currentMonthKey, deriveWalletBalances, getOpeningMonth, monthKeyOf } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { getWalletUsage } from "@/lib/walletData";
import type { BudgetPeriod, CategoryKind } from "@/lib/types";

// Local helpers — three lines each, kept per action file by design (ATLAS.md §11).
const text = (v: FormDataEntryValue | null) => String(v ?? "").trim();
const optInt = (v: FormDataEntryValue | null) => {
  const n = parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const KINDS: CategoryKind[] = ["income", "expense", "saving", "investment"];
const PERIODS: BudgetPeriod[] = ["daily", "weekly", "monthly", "yearly"];

/**
 * What every add/mutate action on the manage pages returns.
 *
 * These used to `return` silently on bad input, so an empty name looked exactly like a save
 * (atlas-ux-plan-manage-pages.md C3). The shape mirrors `collectLoanMonth`'s `LoanState`, which
 * was the one action in this corner of the app already doing it right; `id` is what lets an
 * add form jump to the row it just created.
 */
export interface ManageState {
  ok?: boolean;
  error?: string;
  nonce?: number;
  id?: number;
}

function revalidateManage() {
  // Flush the cross-request data cache for every slow-moving table. Coarse on purpose —
  // single-user app, and one spare query per table on the next render beats tracking which
  // action touched which table. updateTag (Next 16) expires immediately, so the render
  // returned by this very action already sees the new rows.
  for (const tag of ALL_TAGS) updateTag(tag);

  revalidatePath("/more/wallets");
  revalidatePath("/more/categories");
  revalidatePath("/more/providers");
  revalidatePath("/more/budgets");
  revalidatePath("/more/cards");
  revalidatePath("/dashboard");
  revalidatePath("/history");
  // The app layout feeds the Add sheet its wallets and categories — refresh it too.
  revalidatePath("/", "layout");
}

// =============================================================================
// Wallets
// =============================================================================

export async function addWallet(
  _prev: ManageState,
  formData: FormData
): Promise<ManageState> {
  const name = text(formData.get("name"));
  if (!name) return { error: "Give the wallet a name." };

  const sb = supabaseServer();
  const { data: last } = await sb
    .from("wallets")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await sb.from("wallets").insert({
    name,
    sort_order: Number(last?.sort_order ?? -1) + 1,
  });
  if (error) {
    return {
      error:
        error.code === "23505"
          ? "A wallet with that name already exists."
          : "Could not add the wallet.",
    };
  }
  revalidateManage();
  return { ok: true, nonce: Date.now() };
}

export async function renameWallet(id: number, formData: FormData): Promise<void> {
  const name = text(formData.get("name"));
  if (!name) return;
  await supabaseServer().from("wallets").update({ name }).eq("id", id);
  revalidateManage();
}

export async function toggleWalletArchived(
  id: number,
  archived: boolean
): Promise<void> {
  await supabaseServer().from("wallets").update({ archived }).eq("id", id);
  revalidateManage();
}

/**
 * Write a new wallet order.
 *
 * `activeIds` is the visible (non-archived) list in its new order. Archived wallets keep their
 * relative order and sit after it, then the whole table is renumbered 0..n — so `sort_order`
 * stays gap-free however many times it is reordered. Order only matters to the pickers, and
 * those list active wallets only.
 */
async function writeWalletOrder(activeIds: number[]): Promise<void> {
  const sb = supabaseServer();
  const { data } = await sb
    .from("wallets")
    .select("id, archived")
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });

  const all = (data ?? []) as { id: number; archived: boolean }[];
  const activeSet = new Set(all.filter((w) => !w.archived).map((w) => w.id));
  const moving = activeIds.filter((id) => activeSet.has(id));
  const named = new Set(moving);
  // An active wallet missing from the payload (added meanwhile) keeps its place at the end.
  const rest = all.filter((w) => !w.archived && !named.has(w.id)).map((w) => w.id);
  const archivedIds = all.filter((w) => w.archived).map((w) => w.id);
  const merged = [...moving, ...rest, ...archivedIds];

  await Promise.all(
    merged.map((id, index) =>
      sb.from("wallets").update({ sort_order: index }).eq("id", id)
    )
  );
  revalidateManage();
}

/** Persist a drag-reorder of the active wallets. */
export async function reorderWallets(orderedIds: number[]): Promise<void> {
  if (orderedIds.length < 2) return;
  await writeWalletOrder(orderedIds);
}

/** Move a wallet one step up or down among the active wallets (the no-drag path). */
export async function moveWallet(id: number, delta: number): Promise<void> {
  const sb = supabaseServer();
  const { data } = await sb
    .from("wallets")
    .select("id")
    .eq("archived", false)
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });

  const list = ((data ?? []) as { id: number }[]).map((w) => w.id);
  const from = list.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= list.length) return;

  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  await writeWalletOrder(list);
}

/**
 * Hard delete, only for an archived wallet nothing refers to.
 *
 * Re-checked here, not just hidden in the UI: a wallet with ledger rows, trades or a card
 * would lose them (`on delete set null`), so those can only ever be archived.
 */
export async function deleteWallet(id: number): Promise<{ error?: string } | void> {
  const sb = supabaseServer();
  const { data: wallet } = await sb
    .from("wallets")
    .select("archived")
    .eq("id", id)
    .maybeSingle();
  if (!wallet?.archived) return { error: "Archive the wallet first." };

  if ((await getWalletUsage(id)) > 0) {
    return { error: "This wallet has history, so it can only be archived." };
  }

  await sb.from("wallets").delete().eq("id", id);
  revalidateManage();
}

export interface AdjustmentResult {
  ok?: boolean;
  error?: string;
}

/**
 * "Match real balance": book ONE adjustment row for the exact difference, either direction.
 *
 * The row is a one-sided transfer tagged "Adjustment" (lib/adjustment.ts). The Atlas figure
 * the user saw is sent back and re-checked, so a balance that moved while the sheet was open
 * is refused rather than booked against a number the user never saw.
 */
export async function bookAdjustment(input: {
  walletId: number;
  atlas: number;
  real: number;
  date: string;
}): Promise<AdjustmentResult> {
  const { walletId, atlas, real, date } = input;
  if (![walletId, atlas, real].every(Number.isSafeInteger)) {
    return { error: "Enter the real balance as a whole number." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Pick a valid date." };

  const today = todayISO();
  if (date > today) return { error: "The adjustment cannot be dated in the future." };

  // Rows at or before the opening month are already inside the opening balances, so an
  // adjustment dated there would change nothing.
  const openingMonth = await getOpeningMonth();
  if (monthKeyOf(date) <= openingMonth) {
    return { error: "Pick a date after the opening month." };
  }

  const sb = supabaseServer();
  const { data: wallet } = await sb
    .from("wallets")
    .select("id, archived")
    .eq("id", walletId)
    .maybeSingle();
  if (!wallet || wallet.archived) return { error: "That wallet is not available." };

  const balances = await deriveWalletBalances(currentMonthKey());
  const current = balances.get(walletId) ?? 0;
  if (current !== atlas) {
    return { error: "This wallet's balance changed. Close the sheet and open it again." };
  }

  const diff = real - current;
  if (diff === 0) return { error: "Nothing to adjust: the balances already match." };

  const { error } = await sb.from("transactions").insert({
    occurred_on: date,
    type: "transfer",
    amount: Math.abs(diff),
    description: ADJUSTMENT_NOTE,
    category_id: null,
    source_wallet_id: diff < 0 ? walletId : null,
    dest_wallet_id: diff > 0 ? walletId : null,
  });
  if (error) return { error: "Could not book the adjustment." };

  revalidateManage();
  revalidatePath("/charts");
  return { ok: true };
}

// =============================================================================
// Categories
// =============================================================================

export async function addCategory(
  _prev: ManageState,
  formData: FormData
): Promise<ManageState> {
  const name = text(formData.get("name"));
  const rawKind = text(formData.get("kind")) as CategoryKind;
  if (!name) return { error: "Give the category a name." };
  if (!KINDS.includes(rawKind)) return { error: "Pick which kind it is." };

  const sb = supabaseServer();
  const { data: last } = await sb
    .from("categories")
    .select("sort_order")
    .eq("kind", rawKind)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: created, error } = await sb
    .from("categories")
    .insert({
      name,
      kind: rawKind,
      sort_order: Number(last?.sort_order ?? -1) + 1,
    })
    .select("id")
    .maybeSingle();
  if (error) return { error: "Could not save that category." };

  revalidateManage();
  return {
    ok: true,
    nonce: Date.now(),
    id: created ? Number(created.id) : undefined,
  };
}

export async function renameCategory(
  id: number,
  formData: FormData
): Promise<void> {
  const name = text(formData.get("name"));
  if (!name) return;
  await supabaseServer().from("categories").update({ name }).eq("id", id);
  revalidateManage();
}

export async function toggleCategoryArchived(
  id: number,
  archived: boolean
): Promise<void> {
  await supabaseServer().from("categories").update({ archived }).eq("id", id);
  revalidateManage();
}

export async function setCategoryPeriod(
  id: number,
  formData: FormData
): Promise<void> {
  const period = text(formData.get("period")) as BudgetPeriod;
  if (!PERIODS.includes(period)) return;
  await supabaseServer().from("categories").update({ period }).eq("id", id);
  revalidateManage();
  revalidatePath("/more/cashflow");
}

export async function setCategoryFavorite(
  id: number,
  isFavorite: boolean
): Promise<void> {
  await supabaseServer()
    .from("categories")
    .update({ is_favorite: isFavorite })
    .eq("id", id);
  revalidateManage();
}

export async function setCategoryInstallment(
  id: number,
  isInstallment: boolean
): Promise<void> {
  await supabaseServer()
    .from("categories")
    .update({ is_installment: isInstallment })
    .eq("id", id);
  revalidateManage();
}

/**
 * Move a category up or down within its own kind.
 *
 * Each kind is its own list on the page, so a move never crosses the
 * Expense/Income/Saving/Investment boundary — the kind is read from the row, so the caller
 * only ever says which way.
 *
 * Archived rows are hidden unless `?archived=1`, and an archived category is only movable
 * while they are shown. So when the mover is active, the hop skips archived neighbours: the
 * row lands where the user watched it land instead of silently trading places with something
 * invisible.
 *
 * Renumbers the kind 0..n rather than swapping two values, so `sort_order` stays gap-free
 * however many times it is reordered.
 */
export async function moveCategory(id: number, delta: number): Promise<void> {
  const sb = supabaseServer();
  const { data } = await sb
    .from("categories")
    .select("id, kind, archived")
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });

  const all = (data ?? []) as { id: number; kind: CategoryKind; archived: boolean }[];
  const self = all.find((c) => c.id === id);
  if (!self) return;

  const list = all.filter((c) => c.kind === self.kind);
  const from = list.findIndex((c) => c.id === id);
  const step = delta < 0 ? -1 : 1;
  let to = from + step;
  if (!self.archived) while (list[to]?.archived) to += step;
  if (from < 0 || to < 0 || to >= list.length) return;

  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);

  await Promise.all(
    list.map((c, index) =>
      sb.from("categories").update({ sort_order: index }).eq("id", c.id)
    )
  );
  revalidateManage();
}

/**
 * Hard delete, permitted only once the category is already archived.
 *
 * Safe by FK design (ATLAS.md §14.13): transactions go uncategorized via
 * `on delete set null`, budgets cascade, and paylater items unlink. Verifying `archived`
 * first is what makes it a deliberate act rather than an accident.
 */
export async function deleteCategory(id: number): Promise<ManageState> {
  const sb = supabaseServer();
  const { data: category } = await sb
    .from("categories")
    .select("archived")
    .eq("id", id)
    .maybeSingle();
  if (!category) return { error: "That category is already gone." };
  if (!category.archived) {
    return { error: "Archive it first — that's what makes deleting deliberate." };
  }

  await sb.from("categories").delete().eq("id", id);
  revalidateManage();
  return { ok: true, nonce: Date.now() };
}

/**
 * Persist a drag-reorder of one kind's list.
 *
 * `orderedIds` is what the user can SEE, in its new order — archived rows are hidden unless
 * `?archived=1`, so the payload is usually a subset of the kind. Numbering it 0..n directly
 * would collide with the hidden rows' existing sort_order, so the visible ids are spliced
 * back into the kind's full order instead: every slot a payload row occupied is refilled
 * from the payload in its new sequence, and hidden rows keep the slot they had. The kind is
 * then renumbered 0..n, so sort_order stays gap-free.
 */
export async function reorderCategories(orderedIds: number[]): Promise<void> {
  if (orderedIds.length < 2) return;
  const sb = supabaseServer();
  const { data } = await sb
    .from("categories")
    .select("id, kind")
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });

  const all = (data ?? []) as { id: number; kind: CategoryKind }[];
  const kind = all.find((c) => c.id === orderedIds[0])?.kind;
  if (!kind) return;

  // Anything the payload names outside this kind is dropped: the page renders one list per
  // kind, so a mixed payload is a bug rather than an intent to move across kinds.
  const list = all.filter((c) => c.kind === kind);
  const inKind = new Set(list.map((c) => c.id));
  const moving = orderedIds.filter((id) => inKind.has(id));
  const movingSet = new Set(moving);

  let cursor = 0;
  const merged = list.map((c) => (movingSet.has(c.id) ? moving[cursor++] : c.id));

  await Promise.all(
    merged.map((id, index) =>
      sb.from("categories").update({ sort_order: index }).eq("id", id)
    )
  );
  revalidateManage();
}

// =============================================================================
// Category groups — mixed-kind collections that drive the Add sheet
// =============================================================================

export async function addGroup(
  _prev: ManageState,
  formData: FormData
): Promise<ManageState> {
  const name = text(formData.get("name"));
  if (!name) return { error: "Give the group a name." };

  const sb = supabaseServer();
  const { data: last } = await sb
    .from("category_groups")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: created, error } = await sb
    .from("category_groups")
    .insert({
      name,
      sort_order: Number(last?.sort_order ?? -1) + 1,
    })
    .select("id")
    .maybeSingle();
  if (error) return { error: "Could not save that group." };

  revalidateManage();
  return {
    ok: true,
    nonce: Date.now(),
    id: created ? Number(created.id) : undefined,
  };
}

export async function renameGroup(id: number, formData: FormData): Promise<void> {
  const name = text(formData.get("name"));
  if (!name) return;
  await supabaseServer().from("category_groups").update({ name }).eq("id", id);
  revalidateManage();
}

export async function toggleGroupArchived(
  id: number,
  archived: boolean
): Promise<void> {
  await supabaseServer().from("category_groups").update({ archived }).eq("id", id);
  revalidateManage();
}

export async function moveGroup(id: number, delta: number): Promise<void> {
  const sb = supabaseServer();
  const { data } = await sb
    .from("category_groups")
    .select("id")
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });

  const list = (data ?? []) as { id: number }[];
  const from = list.findIndex((g) => g.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= list.length) return;

  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);

  await Promise.all(
    list.map((g, index) =>
      sb.from("category_groups").update({ sort_order: index }).eq("id", g.id)
    )
  );
  revalidateManage();
}

/**
 * Persist a drag-reorder of the groups list. Every group renders, archived included, so the
 * payload is the whole list and a straight 0..n renumber is complete.
 */
export async function reorderGroups(orderedIds: number[]): Promise<void> {
  if (orderedIds.length < 2) return;
  const sb = supabaseServer();
  await Promise.all(
    orderedIds.map((id, index) =>
      sb.from("category_groups").update({ sort_order: index }).eq("id", id)
    )
  );
  revalidateManage();
}

/** Hard delete, permitted only once archived. Memberships cascade; categories survive. */
export async function deleteGroup(id: number): Promise<ManageState> {
  const sb = supabaseServer();
  const { data: group } = await sb
    .from("category_groups")
    .select("archived")
    .eq("id", id)
    .maybeSingle();
  if (!group) return { error: "That group is already gone." };
  if (!group.archived) {
    return { error: "Archive it first — that's what makes deleting deliberate." };
  }

  await sb.from("category_groups").delete().eq("id", id);
  revalidateManage();
  return { ok: true, nonce: Date.now() };
}

/** Add one category to a group — fed by the "Add a category…" select on the manage page. */
export async function addGroupMember(
  groupId: number,
  formData: FormData
): Promise<void> {
  const categoryId = optInt(formData.get("category_id"));
  if (!categoryId) return;
  await supabaseServer()
    .from("category_group_members")
    .upsert(
      { group_id: groupId, category_id: categoryId },
      { onConflict: "group_id,category_id" }
    );
  revalidateManage();
}

/** Put a category into, or take it out of, one group. */
export async function toggleGroupMember(
  groupId: number,
  categoryId: number,
  member: boolean
): Promise<void> {
  const sb = supabaseServer();
  if (member) {
    await sb
      .from("category_group_members")
      .upsert(
        { group_id: groupId, category_id: categoryId },
        { onConflict: "group_id,category_id" }
      );
  } else {
    await sb
      .from("category_group_members")
      .delete()
      .eq("group_id", groupId)
      .eq("category_id", categoryId);
  }
  revalidateManage();
}

// =============================================================================
// Installment providers
//
// Provider <-> category stay 1:1. This is the ONE place a category is created from a name,
// and the name is the user's own provider name — never a hardcoded literal (ATLAS.md §11).
// =============================================================================

export async function resolveProviderCategory(
  providerId: number
): Promise<number | null> {
  const sb = supabaseServer();
  const { data: provider } = await sb
    .from("paylater_providers")
    .select("id, name, category_id")
    .eq("id", providerId)
    .maybeSingle();
  if (!provider) return null;

  // Reuse the linked category if it still exists.
  if (provider.category_id) {
    const { data: existing } = await sb
      .from("categories")
      .select("id")
      .eq("id", provider.category_id)
      .maybeSingle();
    if (existing) return Number(existing.id);
  }

  // Otherwise find or create an expense category named after the provider.
  const { data: byName } = await sb
    .from("categories")
    .select("id")
    .eq("kind", "expense")
    .eq("name", provider.name)
    .maybeSingle();

  let categoryId = byName ? Number(byName.id) : null;

  if (!categoryId) {
    const { data: created } = await sb
      .from("categories")
      .insert({ kind: "expense", name: provider.name, is_installment: true })
      .select("id")
      .maybeSingle();
    categoryId = created ? Number(created.id) : null;
  } else {
    await sb.from("categories").update({ is_installment: true }).eq("id", categoryId);
  }

  if (categoryId) {
    await sb
      .from("paylater_providers")
      .update({ category_id: categoryId })
      .eq("id", providerId);
  }

  // This path mutated categories and the provider link, and it can run from actions that
  // never call revalidateManage (the paylater pay actions) — flush the tags itself.
  updateTag(TAGS.categories);
  updateTag(TAGS.paylaterProviders);

  return categoryId;
}

export async function addProvider(formData: FormData): Promise<void> {
  const name = text(formData.get("name"));
  if (!name) return;

  const sb = supabaseServer();
  const { data: last } = await sb
    .from("paylater_providers")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: created } = await sb
    .from("paylater_providers")
    .insert({ name, sort_order: Number(last?.sort_order ?? -1) + 1 })
    .select("id")
    .maybeSingle();

  if (created) await resolveProviderCategory(Number(created.id));
  revalidateManage();
  revalidatePath("/more/paylater");
}

/** Renaming a provider renames its category too — best effort, so a clash cannot block it. */
export async function renameProvider(
  id: number,
  formData: FormData
): Promise<void> {
  const name = text(formData.get("name"));
  if (!name) return;

  const sb = supabaseServer();
  const { data: provider } = await sb
    .from("paylater_providers")
    .select("category_id")
    .eq("id", id)
    .maybeSingle();

  await sb.from("paylater_providers").update({ name }).eq("id", id);
  if (provider?.category_id) {
    await sb.from("categories").update({ name }).eq("id", provider.category_id);
  }

  revalidateManage();
  revalidatePath("/more/paylater");
}

export async function toggleProviderArchived(
  id: number,
  archived: boolean
): Promise<void> {
  await supabaseServer()
    .from("paylater_providers")
    .update({ archived })
    .eq("id", id);
  revalidateManage();
  revalidatePath("/more/paylater");
}

export async function moveProvider(id: number, delta: number): Promise<void> {
  const sb = supabaseServer();
  const { data } = await sb
    .from("paylater_providers")
    .select("id")
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });

  const list = (data ?? []) as { id: number }[];
  const from = list.findIndex((p) => p.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= list.length) return;

  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);

  await Promise.all(
    list.map((p, index) =>
      sb.from("paylater_providers").update({ sort_order: index }).eq("id", p.id)
    )
  );
  revalidateManage();
  revalidatePath("/more/paylater");
}

// =============================================================================
// Settings
// =============================================================================

export interface SettingsState {
  ok?: boolean;
  error?: string;
  nonce?: number;
}

export async function saveAppSettings(
  _prev: SettingsState,
  formData: FormData
): Promise<SettingsState> {
  const entries: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    // Only the mapping keys — never `opening_month`, which the app owns.
    if (key.startsWith("cat_") || key.startsWith("wallet_")) {
      entries[key] = String(value ?? "");
    }
  }

  try {
    await saveSettings(entries);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save." };
  }

  updateTag(TAGS.appSettings);
  revalidatePath("/more/settings");
  revalidatePath("/dashboard");
  revalidatePath("/stocks");
  revalidatePath("/bonds");
  revalidatePath("/crypto");
  revalidatePath("/etf");
  revalidatePath("/more/cards");
  revalidatePath("/more/forex");
  revalidatePath("/more/loans");
  revalidatePath("/more/cashflow");

  return { ok: true, nonce: Date.now() };
}

// =============================================================================
// Session
// =============================================================================

export async function logout(): Promise<void> {
  // Next 16: cookies() is async.
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  redirect("/login");
}
