/**
 * Data-cache tags for the slow-moving tables — the ones cached across requests with
 * `unstable_cache` and flushed by `revalidateTag` from the actions that write them.
 *
 * Everything else (transactions, balances, budgets, trades, loans) is cached one level down,
 * per Supabase request, under the single `db` tag, which any write flushes
 * (lib/supabaseServer.ts).
 */
export const TAGS = {
  db: "db",
  wallets: "wallets",
  categories: "categories",
  categoryGroups: "category-groups",
  groupMembers: "group-members",
  paylaterProviders: "paylater-providers",
  appSettings: "app-settings",
} as const;

export const ALL_TAGS: string[] = Object.values(TAGS);
