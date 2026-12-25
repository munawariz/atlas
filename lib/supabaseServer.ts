import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { revalidateTag, updateTag } from "next/cache";
import { TAGS } from "./cacheTags";

// Module-level cached client built from the service-role key. This must NEVER be imported by
// a client component — every lib module that touches it starts with `import "server-only"`.

let cached: SupabaseClient | null = null;

// Every table read (GET, plus the READ_RPCS) is kept in Next's data cache until the app writes something. All
// reads and writes pass through this one client, so no action has to remember to flush.
// The age limit only covers edits made outside this deployment (Supabase dashboard, SQL, a
// second server on the same database): those show up within about ten minutes, on the load
// after the first stale one.
const MAX_AGE_SECONDS = 600;

// Functions called with POST that only read. Any other POST/PATCH/DELETE counts as a write.
const READ_RPCS = ["fn_txn_date_range", "fn_savings_buckets", "fn_forex_linked_txn_ids"];

function flushReads(): void {
  try {
    updateTag(TAGS.db); // server actions: the same request already reads fresh rows
  } catch {
    try {
      revalidateTag(TAGS.db, { expire: 0 }); // route handlers
    } catch {
      // Writing during a render (getOpeningMonth's one-time upsert) cannot flush. The age
      // limit covers it.
    }
  }
}

async function cachingFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const send = process.env.ATLAS_QUERY_LOG === "1" ? loggingFetch : fetch;

  // HEAD counts guard deletes, so they always ask the database.
  if (method === "HEAD") return send(input, init);
  // The POST body is part of the cache key, so each set of arguments is kept separately.
  if (method === "GET" || READ_RPCS.some((name) => url.pathname.endsWith(`/rpc/${name}`))) {
    return send(input, { ...init, next: { revalidate: MAX_AGE_SECONDS, tags: [TAGS.db] } });
  }
  try {
    return await send(input, init);
  } finally {
    flushReads(); // even on failure: the write may have landed before the error
  }
}

// Set ATLAS_QUERY_LOG=1 to count and log every PostgREST request, cache hits included. The counter resets per process, not per request; watch the deltas.
let queryCount = 0;

function loggingFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  queryCount += 1;
  console.log(`[sb] #${queryCount} ${init?.method ?? "GET"} ${url.pathname}${url.search}`);
  return fetch(input, init);
}

export function supabaseServer(): SupabaseClient {
  if (cached) return cached;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error(
      "SUPABASE_URL is not set. Copy .example.env to .env.local and fill in your Supabase project URL."
    );
  }
  if (!key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is not set. Copy .example.env to .env.local and fill in your service-role key."
    );
  }

  cached = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: cachingFetch },
  });
  return cached;
}

/**
 * True when a PostgREST error means "table does not exist" — tolerated on newer tables so the
 * app still boots against a partially migrated database (ATLAS.md §14.4).
 *
 * Two codes, because PostgREST answers for an unmigrated table before Postgres ever sees the
 * query: PGRST205 is its own schema-cache miss (what you actually get today), 42P01 is
 * Postgres's undefined_table. Matching only the latter meant a page for a table the database
 * has never had would throw instead of rendering empty.
 */
export function isMissingTable(error: { code?: string } | null | undefined): boolean {
  return error?.code === "42P01" || error?.code === "PGRST205";
}

/**
 * True when a PostgREST error means "function does not exist" — PGRST202 is PostgREST's
 * schema-cache miss, 42883 is Postgres itself. Callers of the perf RPCs (0002_perf_rpc.sql)
 * fall back to their legacy JS scans on this, so an un-migrated database keeps working.
 */
export function isMissingFunction(
  error: { code?: string } | null | undefined
): boolean {
  return error?.code === "PGRST202" || error?.code === "42883";
}
