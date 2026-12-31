| `Coupon {NAME}` | `Kupon {NAME}` |
| `Buy {n} {SYMBOL}` / `Sell {n} {SYMBOL}` (crypto) | `Beli {n} {SYMBOL}` / `Jual {n} {SYMBOL}` |
| `Loss {SYMBOL}` | `Cut loss {SYMBOL}` || Crypto Profit / Crypto Loss | *unchanged* |
| Stock / Bonds / Forex / Crypto (buckets) | *unchanged* |# Build "Atlas" — a mobile-first personal finance PWA

You are building a complete, production-ready web application from scratch. Read this entire
document before writing code. Follow it precisely — the data model and money conventions are
load-bearing, and small deviations break the whole ledger.

---

## 0. What you are building

**Atlas** is a single-user (shared-password) personal finance tracker, designed phone-first and
installable as a PWA. It replaces a spreadsheet: you log every movement of money, and the app
derives net worth, budgets, savings buckets, installment schedules, loans receivable, and an
investment portfolio (stocks / bonds / crypto / forex) from that one ledger.

Currency is **Indonesian Rupiah (IDR)**. Money is stored as **integer rupiah — never floats,
never cents**.

Everything is self-hostable: the user brings their own Supabase project, sets a password, and
customizes categories/wallets in-app. Nothing is hardcoded to one person's setup.

### 0.1 Language — English by default

**Every string in this app is English**: UI copy, default category names, seeded data, and the
descriptions written onto auto-generated transactions. Do not emit Indonesian — or any other
language — unless the person commissioning the build explicitly asks for it.

`Rp` / `IDR` are a *currency*, not a language choice. Keep them, the same way you'd keep `$` or
`€`. Everything that is genuinely localizable funnels through one place, so a language swap is a
single edit rather than a hunt through the tree:

```ts
// lib/format.ts
export const LOCALE = "en-US";   // number grouping + month names
export const CURRENCY = "IDR";   // the money being tracked — independent of LOCALE
```

If the user *does* ask for Bahasa Indonesia, set `LOCALE = "id-ID"` and apply the substitution
table in **Appendix A**. Nothing else in the build changes.

---

## 1. Tech stack (use exactly these)

| Concern | Choice |
|---|---|
| Framework | **Next.js 16** (App Router, React Server Components, Server Actions) |
| React | **19.2** |
| Language | TypeScript 5, `strict: true` |
| Styling | **Tailwind CSS v4** (CSS-first `@theme` config, `@tailwindcss/postcss`) |
| Database | **Supabase** (Postgres) via `@supabase/supabase-js`, **service-role key, server-only** |
| Auth | Shared password → signed **HS256 JWT** cookie via `jose` |
| Excel export | `exceljs` |
| Migration runner | `pg` in a plain Node script |
| Server-only guard | `server-only` package |
| Fonts | `next/font/google` — **JetBrains Mono** (display/mono) + **Hanken Grotesk** (sans) |

`package.json`:

```json
{
  "name": "atlas",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "migrate": "node scripts/migrate.mjs supabase/migrations/0001_init.sql",
    "seed": "node scripts/migrate.mjs supabase/seed.sql"
  },
  "dependencies": {
    "@supabase/supabase-js": "^2.107.0",
    "exceljs": "^4.4.0",
    "jose": "^6.2.3",
    "next": "16.2.7",
    "react": "19.2.4",
    "react-dom": "19.2.4",
    "server-only": "^0.0.1"
  },
  "devDependencies": {
    "@tailwindcss/postcss": "^4",
    "@types/node": "^20",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "pg": "^8.21.0",
    "tailwindcss": "^4",
    "typescript": "^5"
  }
}
```

> **IMPORTANT — Next.js 16 differs from older versions you may have memorized.** Before writing
> routing/middleware/params code, check the installed docs in `node_modules/next/dist/docs/`.
> Known differences this project depends on:
> - **`middleware.ts` is renamed to `proxy.ts`**, and the exported function is `proxy()` (same
>   `NextRequest`/`NextResponse` API, same `config.matcher`). The file lives at the project root.
> - `params` and `searchParams` in pages/layouts are **Promises** — you must `await` them.
> - `cookies()` from `next/headers` is **async** — `await cookies()`.

`tsconfig.json` path alias: `"@/*": ["./*"]`.

`next.config.ts`: enable standalone output **only** inside Docker so Vercel builds are unaffected:

```ts
const nextConfig: NextConfig = {
  output: process.env.DOCKER_BUILD === "1" ? "standalone" : undefined,
};
```

No ESLint config, no test runner — this project ships neither. Do not add them unless asked.

---

## 2. Environment variables

Create `.example.env` (committed) and have the user copy it to `.env.local` (gitignored).
**None of these are exposed to the browser** — there are no `NEXT_PUBLIC_*` vars at all.

```bash
SUPABASE_URL=https://YOUR-PROJECT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
APP_PASSWORD=change-me-to-something-long
COOKIE_SECRET=replace-with-32+-random-bytes-hex
# Only used by the migrate/seed scripts and the Docker `setup` profile:
DATABASE_URL=postgresql://postgres:PASSWORD@HOST:5432/postgres
```

---

## 3. Core domain model — read this twice

### 3.1 The single ledger

**One `transactions` table** discriminated by a `type` enum. `amount` is always **non-negative**;
direction is implied by `type`. Six types:

| type | Meaning | source_wallet_id | dest_wallet_id | category_id |
|---|---|---|---|---|
| `expense` | Money spent | wallet paid from | — | expense category |
| `income` | Money received | — | wallet received into | income category |
| `saving` | Set aside into a saving bucket | funding wallet | — | saving category |
| `investment` | Put into an investment bucket | funding wallet | — | investment category |
| `transfer` | Between two wallets | from | to | null |
| `withdrawal` | Take money **back out** of a saving/investment bucket | — | wallet received into | the bucket's category (saving **or** investment) |

`withdrawal` is the inverse of `saving`/`investment` — it is *not* income. In the UI it is
labeled **"Withdraw"**.

### 3.1b Category groups

Categories keep their hard `kind` (income/expense/saving/investment), but users also organize
them into **groups** — named collections free to mix kinds ("Daily Life" can hold Groceries
(expense), Cashback (income) and Emergency Fund (saving)). A category can belong to **any
number of groups**; membership lives in a `category_group_members` join table.

The Add sheet is one screen, usable with the keyboard open: date chips (**Today** default ·
**Yesterday** · **Other**), the amount, the **favorite** categories (`is_favorite`, starred on
More → Categories; at most two rows) with **All…** opening the full list grouped by kind with
search (shown directly when there are no favorites), one **From** / **To** button that
remembers the wallet last used on this device (`ft_add_wallet`), an optional note, and
**Save** or **Save + next** (keeps date and wallet). Choosing a category **derives the
transaction type from its kind**: expense/saving/investment ask **From**, income asks **To**.
**Move sheet saves the same way**: it closes at once; a failed transfer/withdrawal is kept in a "Not saved" list (localStorage `ft_move_failed`) and the sheet reopens. In "Got paid", an amount of 0 or blank records what the month is still short.

**Save does not wait**: the sheet closes (or clears) at once, a "Saving…" pill shows until the
server answers, and a failed entry is moved into Drafts with the reason and the sheet reopens.
Trade and Forex are text links under the form. Due recurring entries sit in a collapsed
**Drafts** row. Groups stay stored and managed on Categories, but the sheet no longer lists
them. Transfers and withdrawals live in their own **Move sheet** (`components/MoveSheet.tsx`),
opened from the tab bar's fourth slot (which replaced Budget; Budgets is reached via More).

**Editing works like Add** (`components/EditSheet.tsx`, shared parts in `components/sheetParts.tsx`).
History, Charts (an opened category) and Cards (recent activity) call `openEdit()` from
`lib/editStore.ts`; the one sheet lives in the app layout (`components/EditHost.tsx`). Same order
as Add, a fixed height, **Delete** and **Save** pinned above the keyboard, and the type behind a
"Expense ▾" button by the title (transfer/withdrawal ask to continue; the wallet is kept, the
category only if valid for the new type). Save is off until something changed. Save and Delete
close at once; the row changes through an override in the store until the server catches up, and
a failure restores it and reopens the sheet with the typed values. A row leaving the month or
filters gets a "Moved to <Month>" toast with **View**. Forex and adjustment rows still open
`/history/[id]`. Pickers are siblings of the sheet: its entrance transform would trap them inside.

### 3.2 Wallets vs buckets

- **Wallets** hold real cash (Cash, Bank, E-Wallet, Broker). Their sum is **net worth**.
- **Saving/investment categories are buckets**, not wallets. Money moved into a bucket
  *leaves* net worth. A bucket's balance (Home → Saving tab) `= Σ contributions − Σ withdrawals`.
- **Forex holdings are tracked separately** in a foreign currency and are **never counted in
  IDR net worth** — they're shown on their own line with a live reference rate.
- **A credit card is a wallet that runs negative.** A purchase on it is an ordinary `expense`
  from the card's wallet, so it counts as spending the day you swipe and net worth falls by
  what you owe. Paying the bill is a `transfer` into the card — never an expense, or the
  spending would count twice. `credit_cards` holds only the card's terms (see `lib/creditCards.ts`).

### 3.3 Wallet balance rule (memorize it — it appears in 3 places)

```
balance(wallet, month M) = opening_balance
                         + Σ amount where type IN (income, withdrawal) AND dest_wallet   = wallet
                         − Σ amount where type IN (expense, saving, investment) AND source_wallet = wallet
                         − Σ amount where type = transfer AND source_wallet = wallet
                         + Σ amount where type = transfer AND dest_wallet   = wallet
   ... over all transactions with occurred_on <= end of month M
```

Opening balances live in `wallet_balances` at a single **opening month**. That month is **not a
hardcoded constant** — it is `app_settings.opening_month`, so a database that started at a
different point still reconciles (see §8 and §18).

This rule is implemented **three times and they must agree exactly**:
1. A Postgres trigger maintaining `monthly_wallet_delta` (see §4).
2. `deriveWalletBalances()` in `lib/data.ts` (reads the delta table).
3. The dashboard's per-day recomputation (`bumpWallet` loop).

### 3.4 The "override beats recurring rule" pattern

Used **twice**, identically — for category budgets and for stock buy targets:

- A **recurring rule** table keyed by `(entity, effective_from)`. For a given month, the winning
  rule is the one with the **greatest `effective_from <= month`**.
- A **per-month override** table keyed by `(entity, month)`. If a row exists for that month, it
  **wins outright**.

Three save scopes in the UI:
- `month` → write only the per-month override row.
- `forward` → delete later rules + all overrides `>= month`, then upsert a rule at `effective_from = month`.
- `all` → delete every rule and every override for the entity, then insert one rule at `effective_from = '1900-01-01'`.

### 3.5 Auto-booked transactions

Several features create ledger rows automatically and store the resulting `txn_id` so the action
can be reversed cleanly:

| Action | Ledger rows created |
|---|---|
| Pay an installment month | `expense` from wallet, under the **provider's own** installment category |
| Collect a loan month | `income` into wallet, category `cat_loan` |
| Buy stock | `investment` from wallet → `cat_stock` |
| Sell stock | `withdrawal` of the **cost basis** into wallet from `cat_stock`, **plus** a P/L row: `income`/`cat_stock_profit` if profit, `expense`/`cat_stock_loss` if loss |
| Log dividend | `income` into wallet, category `cat_stock_dividend` |
| Buy bond | `investment` from wallet → `cat_bond` |
| Sell bond | `withdrawal` into wallet from `cat_bond` |
| Bond coupon | `income` into wallet, category `cat_bond_coupon` |
| Buy crypto | `investment` from wallet → `cat_crypto` |
| Sell crypto | `withdrawal` of the **cost basis** into wallet from `cat_crypto`, **plus** a P/L row: `income`/`cat_crypto_profit` if profit, `expense`/`cat_crypto_loss` if loss |
| ETF top-up | `investment` from wallet → `cat_etf` (the rupiah paid; the broker's USD cash grows by rupiah ÷ rate) |
| ETF withdraw | `withdrawal` of the USD's **rupiah cost** into wallet from `cat_etf`, **plus** `income`/`cat_etf_profit` or `expense`/`cat_etf_loss` |
| ETF conversion fee / tax (optional, either move) | `expense` from the wallet → `cat_etf_fee` / `cat_etf_tax`, **deducted from the rupiah side**: a top-up's `investment` is the rupiah paid minus both, and only that converts; a withdrawal's charges come off its proceeds (each mapping is filled the first time an amount is entered) |
| ETF buy / sell / dividend | **none** — USD only, inside the broker (see `lib/etf.ts`) |
| Pay a credit card | `transfer` from a cash wallet → the card's wallet (the purchases were already booked as expenses when made) |
| Card interest / fee (from the bill) | `expense` from the card's wallet → `cat_card_interest` / `cat_card_fee` (both `optional`) |
| Buy forex | `investment` from wallet → `cat_forex` |
| Sell forex | `withdrawal` of cost basis into wallet from `cat_forex`, **plus** `income`/`cat_forex_profit` or `expense`/`cat_forex_loss` |

Those `cat_*` values are **`app_settings` keys, not category names**. The app never hardcodes a
category name — it looks the id up through the settings table (§8, `lib/settings.ts`). If a key
is unmapped the action fills it with the key's default category first (§8).

Each auto-booked row also gets a generated `description`. **These are English templates** —
they are what the user reads in History, so they matter:

| Event | `description` |
|---|---|
| Stock buy / sell | `Buy {TICKER} {n} lot` · `Sell {TICKER} {n} lot` |
| Stock realized P/L | `Profit {TICKER} {n} lot` · `Loss {TICKER} {n} lot` |
| Dividend | `Dividend {TICKER}` |
| Bond buy / sell / coupon | `Buy {NAME}` · `Sell {NAME}` · `Coupon {NAME}` |
| Crypto buy / sell | `Buy {n} {SYMBOL}` · `Sell {n} {SYMBOL}` |
| Crypto realized P/L | `Profit {SYMBOL}` · `Loss {SYMBOL}` |
| ETF top-up / withdraw | `Top up {BROKER} · ${USD}` · `Withdraw {BROKER} · ${USD}` |
| ETF realized P/L | `Profit {BROKER} (ETF)` · `Loss {BROKER} (ETF)` |
| Forex buy / sell | `Buy {CUR} (forex)` · `Sell {CUR} (forex)` |
| Forex realized P/L | `Profit {CUR} (forex)` · `Loss {CUR} (forex)` |
| Card payment / interest / fee | `Pay {CARD}` · `Interest {CARD}` · `Fee {CARD}` |
| Installment payment | the installment item's own name |
| Loan collection | the person's name |

**Cost-basis method is average cost** on every investment page, and they all compute it the
same way: **a chronological walk** — a buy adds quantity and cost, a sell removes cost in
proportion to the quantity it takes. `realizedCost = round(qty × avg)`,
`realizedPl = proceeds − realizedCost`. Per lot for stocks (`stockPositions`), per coin on
fractional units for crypto (`cryptoPositions`), per unit for forex (`forexAvgCost`), per unit
for bonds (inline in `getBondPortfolio`, which books no realized P/L — see below).

The proportionality is the whole method: it is what makes selling out empty the position, so
the next buy averages from scratch. `Σ buy_idr / Σ buy_lots` is NOT equivalent — it keeps sold
lots in the denominator, so a ticker bought at 1m, sold in full, then bought again at 2m reports
1.5m against a position that cost 2m. Closed positions must leave no residue.

It follows that **"Invested" in the UI always means the current cost basis**, never a lifetime
sum of buys: the two diverge the moment anything is sold, and a card showing an "invested" that
the average printed beside it does not divide into reads as a bug. No module carries both.
Lifetime buys stays recoverable as `costBasis + proceeds − realizedPl` wherever it is wanted.

Bonds are the one partial case: they walk cost the same way, but a sale books only the plain
`withdrawal` above — there is no `realized_pl` column and no P/L row, so the difference between
what a bond fetched and what it cost is not recorded anywhere. Adding it is a schema change.

Undoing any of these deletes the linked `txn_id` (and `pl_txn_id`) rows.

---

## 4. Database schema — `supabase/migrations/0001_init.sql`

Write this as **one idempotent file** that is safe to re-run forever (`create ... if not exists`,
`alter table ... add column if not exists`, `on conflict do nothing`). It must never touch user
data.

```sql
create type category_kind as enum ('income', 'expense', 'saving', 'investment');
create type txn_type as enum ('expense', 'income', 'saving', 'investment', 'transfer', 'withdrawal');
alter type txn_type add value if not exists 'withdrawal';

create table if not exists wallets (
  id bigint generated always as identity primary key,
  name text not null unique,
  sort_order int not null default 0,
  archived boolean not null default false
);

create table if not exists categories (
  id bigint generated always as identity primary key,
  kind category_kind not null,
  name text not null,
  sort_order int not null default 0,
  archived boolean not null default false,
  unique (kind, name)
);
-- Budget cadence bound to the category: 'daily' | 'weekly' | 'monthly' | 'yearly'.
-- Weeks run Monday→Sunday.
alter table categories add column if not exists period text not null default 'monthly';
-- Marks an expense category as an installment category (one per paylater provider), so the
-- stats page can separate installment spend from normal spend.
alter table categories add column if not exists is_installment boolean not null default false;
-- Favorites are the Add sheet's category chips (§3.1b).
alter table categories add column if not exists is_favorite boolean not null default false;

-- Groups: user-named, mixed-kind collections of categories (§3.1b).
create table if not exists category_groups (
  id bigint generated always as identity primary key,
  name text not null unique,
  sort_order int not null default 0,
  archived boolean not null default false
);
create table if not exists category_group_members (
  group_id bigint not null references category_groups(id) on delete cascade,
  category_id bigint not null references categories(id) on delete cascade,
  primary key (group_id, category_id)
);

create table if not exists transactions (
  id bigint generated always as identity primary key,
  occurred_on date not null,
  type txn_type not null,
  amount bigint not null check (amount >= 0),
  description text,
  category_id bigint references categories(id) on delete set null,
  source_wallet_id bigint references wallets(id) on delete set null,
  dest_wallet_id bigint references wallets(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_txn_occurred_on on transactions (occurred_on);
create index if not exists idx_txn_type on transactions (type);
create index if not exists idx_txn_category on transactions (category_id);

-- Opening balances, all stored at the single month given by app_settings.opening_month.
create table if not exists wallet_balances (
  id bigint generated always as identity primary key,
  month date not null,
  wallet_id bigint not null references wallets(id) on delete cascade,
  balance bigint not null default 0,
  unique (month, wallet_id)
);

-- Per-month budget OVERRIDE.
create table if not exists budgets (
  id bigint generated always as identity primary key,
  category_id bigint not null references categories(id) on delete cascade,
  month date not null,
  amount bigint not null default 0,
  unique (category_id, month)
);

-- Recurring budget RULE, versioned by effective_from.
create table if not exists recurring_budgets (
  id bigint generated always as identity primary key,
  category_id bigint not null references categories(id) on delete cascade,
  amount bigint not null default 0,
  effective_from date not null,
  unique (category_id, effective_from)
);

-- Key/value app settings. The ONLY place category/wallet choices for automated transactions
-- live, plus `opening_month`. Nothing in the app hardcodes a category name.
create table if not exists app_settings (key text primary key, value text);

-- opening_month: the single month `wallet_balances` stores starting balances at.
-- Adopt an existing database's month if one is already in use; otherwise leave it for the app
-- to set on first save. Never overwrite an existing value.
insert into app_settings (key, value)
select 'opening_month', to_char(min(month), 'YYYY-MM-DD') from wallet_balances
having min(month) is not null
on conflict (key) do nothing;

-- Installment purchases spread over months.
create table if not exists paylater_items (
  id bigint generated always as identity primary key,
  item text not null,
  monthly_amount bigint not null default 0,
  first_month_date date not null,
  last_month_date date not null,
  category_id bigint references categories(id) on delete set null,  -- legacy/unused
  note text
);

-- Installment providers (Credit Card, Paylater, Store Credit...). Each owns a 1:1
-- installment expense category named after it.
create table if not exists paylater_providers (
  id bigint generated always as identity primary key,
  name text not null unique,
  sort_order integer not null default 0,
  archived boolean not null default false,
  category_id bigint references categories(id) on delete set null
);
alter table paylater_items add column if not exists provider_id bigint
  references paylater_providers(id) on delete set null;

-- Backfill: give every provider its installment category, idempotently.
insert into categories (kind, name, is_installment)
  select 'expense', p.name, true from paylater_providers p where p.category_id is null
  on conflict (kind, name) do update set is_installment = true;
update paylater_providers p set category_id = c.id from categories c
  where c.kind = 'expense' and c.name = p.name and p.category_id is null;

-- One row per PAID installment month. expense_txn_id links the expense it booked.
create table if not exists paylater_payments (
  id bigint generated always as identity primary key,
  item_id bigint not null references paylater_items(id) on delete cascade,
  month date not null,
  expense_txn_id bigint references transactions(id) on delete set null,
  unique (item_id, month)
);

-- Foreign-currency holdings. `units` is the CURRENT balance; NOT counted in IDR net worth.
create table if not exists forex_accounts (
  id bigint generated always as identity primary key,
  name text not null unique,
  currency text not null,          -- ISO code, e.g. 'JPY'
  units numeric not null default 0
);

create table if not exists forex_transactions (
  id bigint generated always as identity primary key,
  account_id bigint not null references forex_accounts(id) on delete cascade,
  occurred_on date not null,
  direction text not null,         -- 'buy' | 'sell'
  idr bigint not null,
  units numeric not null,
  wallet_id bigint references wallets(id) on delete set null,
  txn_id bigint references transactions(id) on delete set null,     -- buy = investment / sell = cost-basis withdrawal
  pl_txn_id bigint references transactions(id) on delete set null,  -- realized P/L on a sell
  realized_pl bigint
);

-- Loans = money OTHER PEOPLE owe the user, collected monthly (receivables).
create table if not exists loans (
  id bigint generated always as identity primary key,
  person text not null,
  note text,
  installment bigint not null default 0,
  lender text
);

create table if not exists loan_payments (
  id bigint generated always as identity primary key,
  loan_id bigint not null references loans(id) on delete cascade,
  period_month date not null,
  paid boolean not null default false,
  income_txn_id bigint references transactions(id) on delete set null,
  amount bigint,                   -- running total collected so far; null = nothing yet
  unique (loan_id, period_month)
);

-- One row per collection actually received. A month can take several: a partial collection
-- leaves the slot open, so `loan_payments.paid` flips only once the full installment is in,
-- and `loan_payments.amount` carries the running total these rows sum to.
create table if not exists loan_collections (
  id bigint generated always as identity primary key,
  payment_id bigint not null references loan_payments(id) on delete cascade,
  amount bigint not null,
  occurred_on date not null,
  txn_id bigint references transactions(id) on delete set null
);
create index if not exists idx_loan_collections_payment on loan_collections (payment_id);

-- Adoption: every month already marked collected becomes its single collection. The
-- `not exists` guard is what makes a re-run add nothing.
insert into loan_collections (payment_id, amount, occurred_on, txn_id)
select p.id,
       coalesce(p.amount, l.installment),
       coalesce(t.occurred_on, p.period_month),
       p.income_txn_id
from loan_payments p
join loans l on l.id = p.loan_id
left join transactions t on t.id = p.income_txn_id
where p.paid
  and not exists (select 1 from loan_collections c where c.payment_id = p.id);

-- `amount` used to read "null = the full installment"; it now carries the running total, so a
-- month collected before this migration has to spell its number out.
update loan_payments p
   set amount = l.installment
  from loans l
 where l.id = p.loan_id and p.paid and p.amount is null;

-- A partial used to close its month outright, which is what made a part-collected loan read
-- as fully collected. Reopen every month whose collections never reached the installment —
-- the money stays counted, the remainder becomes collectable again.
update loan_payments p
   set paid = false
  from loans l
 where l.id = p.loan_id
   and p.paid
   and coalesce(p.amount, l.installment) < l.installment;

-- Stock trades. Quantity is in lots; 1 lot = 100 shares (IDX market convention).
create table if not exists stock_trades (
  id bigint generated always as identity primary key,
  ticker text not null,
  side text not null check (side in ('buy', 'sell')),
  lots integer not null check (lots > 0),
  idr bigint not null,             -- money spent (buy) / received (sell)
  occurred_on date not null,
  opening boolean not null default false,  -- pre-existing holding, books no money movement
  wallet_id bigint references wallets(id) on delete set null,
  txn_id bigint references transactions(id) on delete set null,
  pl_txn_id bigint references transactions(id) on delete set null,
  realized_pl bigint
);
create index if not exists idx_stock_trades_ticker on stock_trades (ticker);

-- Recurring monthly buy target (base rule, versioned like recurring_budgets).
create table if not exists stock_targets (
  id bigint generated always as identity primary key,
  ticker text not null,
  lots integer not null default 1 check (lots > 0),
  price bigint                     -- speculative price/share for cashflow estimates
);
alter table stock_targets add column if not exists effective_from date not null default '1900-01-01';
alter table stock_targets drop constraint if exists stock_targets_ticker_key;
create unique index if not exists stock_targets_ticker_eff_key on stock_targets (ticker, effective_from);

-- Per-month override of a stock buy target (mirrors `budgets`).
create table if not exists stock_target_months (
  id bigint generated always as identity primary key,
  ticker text not null,
  month date not null,
  lots integer not null check (lots > 0),
  price bigint,
  unique (ticker, month)
);
create index if not exists idx_stock_target_months_month on stock_target_months (month);

-- Dividends kept in their own table so lifetime per-ticker totals survive selling out.
create table if not exists stock_dividends (
  id bigint generated always as identity primary key,
  ticker text not null,
  idr bigint not null check (idr > 0),
  occurred_on date not null,
  wallet_id bigint references wallets(id) on delete set null,
  txn_id bigint references transactions(id) on delete set null,
  note text
);
create index if not exists idx_stock_dividends_ticker on stock_dividends (ticker);

-- Bonds: buy/sell move principal in/out of the "Bonds" bucket; coupons are income.
create table if not exists bond_trades (
  id bigint generated always as identity primary key,
  name text not null,              -- bond series / issue name, free text
  side text not null check (side in ('buy', 'sell', 'coupon')),
  units numeric not null default 0,
  idr bigint not null,
  occurred_on date not null,
  wallet_id bigint references wallets(id) on delete set null,
  txn_id bigint references transactions(id) on delete set null
);
create index if not exists idx_bond_trades_name on bond_trades (name);

-- Crypto: fractional coins, average cost per coin, realized P/L booked like a stock sale.
create table if not exists crypto_trades (
  id bigint generated always as identity primary key,
  symbol text not null,            -- coin symbol, e.g. BTC / ETH
  side text not null check (side in ('buy', 'sell')),
  units numeric not null check (units > 0),
  idr bigint not null,
  occurred_on date not null,
  opening boolean not null default false,
  wallet_id bigint references wallets(id) on delete set null,
  txn_id bigint references transactions(id) on delete set null,
  pl_txn_id bigint references transactions(id) on delete set null,
  realized_pl bigint
);
create index if not exists idx_crypto_trades_symbol on crypto_trades (symbol);
```

### 4.1 Materialized monthly deltas + trigger (performance-critical)

The Stats page must never sum the whole ledger. Maintain a tiny `(month, wallet)` delta table
with a trigger, then `balance at end of M = opening + Σ delta where month <= M`.

```sql
create table if not exists monthly_wallet_delta (
  month date not null,
  wallet_id bigint not null references wallets(id) on delete cascade,
  delta bigint not null default 0,
  primary key (month, wallet_id)
);

create or replace function ft_apply_delta(p_month date, p_wallet bigint, p_amt bigint)
returns void language sql as $$
  insert into monthly_wallet_delta (month, wallet_id, delta) values (p_month, p_wallet, p_amt)
  on conflict (month, wallet_id) do update set delta = monthly_wallet_delta.delta + excluded.delta;
$$;

-- sgn = +1 to apply, -1 to reverse. Mirrors the balance rule EXACTLY.
create or replace function ft_row_to_delta(r transactions, sgn int)
returns void language plpgsql as $$
declare m date := date_trunc('month', r.occurred_on)::date;
begin
  if r.type in ('income', 'withdrawal') then
    if r.dest_wallet_id is not null then perform ft_apply_delta(m, r.dest_wallet_id, sgn * r.amount); end if;
  elsif r.type = 'transfer' then
    if r.source_wallet_id is not null then perform ft_apply_delta(m, r.source_wallet_id, -sgn * r.amount); end if;
    if r.dest_wallet_id   is not null then perform ft_apply_delta(m, r.dest_wallet_id,    sgn * r.amount); end if;
  else -- expense, saving, investment
    if r.source_wallet_id is not null then perform ft_apply_delta(m, r.source_wallet_id, -sgn * r.amount); end if;
  end if;
end;
$$;

create or replace function ft_txn_delta_trigger() returns trigger language plpgsql as $$
begin
  if (TG_OP = 'INSERT') then perform ft_row_to_delta(NEW, 1);
  elsif (TG_OP = 'DELETE') then perform ft_row_to_delta(OLD, -1);
  elsif (TG_OP = 'UPDATE') then perform ft_row_to_delta(OLD, -1); perform ft_row_to_delta(NEW, 1);
  end if;
  return null;
end;
$$;

drop trigger if exists txn_delta on transactions;
create trigger txn_delta after insert or update or delete on transactions
  for each row execute function ft_txn_delta_trigger();

-- Rebuild from scratch at the end of the migration (idempotent).
truncate monthly_wallet_delta;
insert into monthly_wallet_delta (month, wallet_id, delta)
select date_trunc('month', occurred_on)::date, wid, sum(amt) from (
  select occurred_on, dest_wallet_id   as wid,  amount from transactions where type in ('income','withdrawal') and dest_wallet_id is not null
  union all
  select occurred_on, source_wallet_id as wid, -amount from transactions where type in ('expense','saving','investment') and source_wallet_id is not null
  union all
  select occurred_on, source_wallet_id as wid, -amount from transactions where type = 'transfer' and source_wallet_id is not null
  union all
  select occurred_on, dest_wallet_id   as wid,  amount from transactions where type = 'transfer' and dest_wallet_id   is not null
) s(occurred_on, wid, amt)
group by 1, 2;
```

Because the trigger reverses OLD and applies NEW on UPDATE, editing a transaction's date, wallet,
type, or amount keeps balances correct automatically — including moving it across months.

### 4.2 Seed — `supabase/seed.sql`

Separate, idempotent, **fresh databases only** — never run against a populated one. This is the
one file allowed to contain category names, because it is proposing starting data, not resolving
anything at runtime. All names English:

- Wallets: `Cash`, `Bank`, `E-Wallet`, `Broker`
- Income: `Salary`, `Freelance`, `Loan Repayment`, `Trading Profit`, `Dividend`, `Bond Coupon`, `Forex Profit`, `Crypto Profit`
- Expense: `Food`, `Entertainment`, `Other`, `Realized Loss`, `Forex Loss`, `Crypto Loss`
- Saving: `Emergency Fund`
- Investment: `Stock`, `Bonds`, `Forex`, `Crypto`
- Installment providers `Credit Card`, `Paylater`, `Store Credit`, each with a matching
  `is_installment` expense category of the same name, linked 1:1.

A missing mapping is filled on first use (§8), so seeding `app_settings` is optional. It still
pays to write it here, so the seeded names are the ones booked to:

```sql
insert into app_settings (key, value)
select v.key, c.id::text
from (values
  ('cat_loan','income','Loan Repayment'),        ('cat_stock','investment','Stock'),
  ('cat_stock_profit','income','Trading Profit'), ('cat_stock_loss','expense','Realized Loss'),
  ('cat_stock_dividend','income','Dividend'),     ('cat_bond','investment','Bonds'),
  ('cat_bond_coupon','income','Bond Coupon'),     ('cat_forex','investment','Forex'),
  ('cat_forex_profit','income','Forex Profit'),   ('cat_forex_loss','expense','Forex Loss'),
  ('cat_crypto','investment','Crypto'),           ('cat_crypto_profit','income','Crypto Profit'),
  ('cat_crypto_loss','expense','Crypto Loss')
) as v(key, kind, name)
join categories c on c.kind = v.kind::category_kind and c.name = v.name
on conflict (key) do nothing;   -- never clobber an existing mapping
```

`on conflict do nothing` matters: it makes the seed safe to re-run and, more importantly, means
it can never overwrite a mapping an adopted database already has.

### 4.3 Migration runner — `scripts/migrate.mjs`

Plain Node ESM, no framework. It must:
- Parse `.env.local` manually (simple `KEY=value` reader, strip quotes and `#` comments), falling
  back to `process.env.DATABASE_URL`.
- Split the SQL into statements **respecting `$$…$$` dollar-quoted function bodies** and skipping
  `--` line comments — a naive split on `;` corrupts the trigger functions.
- Run each statement individually (auto-commit, no wrapping transaction), and **skip errors
  matching `/already exists/i`** so re-runs are clean.
- Connect with `ssl: { rejectUnauthorized: false }`.
- Take file paths as argv, defaulting to the schema migration.
- Print `<file> — N statement(s) applied` then `✅ Done. Your data is untouched.`

---

## 5. Auth & route protection

`lib/auth.ts` (no `server-only` — the proxy imports it and must stay Edge-safe):

- `SESSION_COOKIE = "ft_session"`, max age 30 days.
- `getSecret()` reads `COOKIE_SECRET`, **throws** if missing or `< 16` chars.
- `createSessionToken()` — `jose` `SignJWT({ ok: true })`, HS256, issued-at + expiry.
- `verifySessionToken(token?)` — returns boolean, catches everything.
- `verifyPassword(input)` — compares against `APP_PASSWORD` **in constant time**: XOR the lengths,
  then XOR every byte up to `max(a.length, b.length)` using `a[i] ?? 0`; return `diff === 0`.
  Return `false` immediately if `APP_PASSWORD` is unset.
- `COOKIE_OPTIONS = { httpOnly: true, sameSite: "lax", secure: NODE_ENV === "production", path: "/", maxAge }`.

`proxy.ts` at the project root (Next 16's middleware):

```ts
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const authed = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (pathname === "/login") {
    if (authed) return NextResponse.redirect(new URL("/add", req.url));
    return NextResponse.next();
  }
  if (!authed) return NextResponse.redirect(new URL("/login", req.url));
  return NextResponse.next();
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|offline.html|robots.txt).*)"],
};
```

`lib/supabaseServer.ts`: `import "server-only"`, module-level cached client built from
`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` with `auth: { persistSession: false, autoRefreshToken: false }`.
Throw a helpful error if either env var is missing. **This must never be imported by a client
component** — every `lib/*` module that touches it starts with `import "server-only"`.

**Read cache.** The client's `fetch` keeps every `GET` and read-only RPC in Next's data cache under the `db` tag,
and any `POST/PATCH/DELETE` through the same client (other than the read-only RPCs listed in
`READ_RPCS`) flushes it, so write only through this client. A new read-only RPC belongs in
`READ_RPCS`. Edits made outside the deployment (dashboard, SQL, another server on the same
database) appear within about 10 minutes. `next.config.ts` also keeps visited pages in the
browser for 30s (`staleTimes`).

There is **no Supabase RLS and no per-user auth** — the password gate is the entire security
boundary, and the service-role key never leaves the server.

---

## 6. Design system

Dark, "deep navy stats terminal" aesthetic. Mobile-only layout: everything is centered in a
`max-w-md` column. This is a **deliberate visual direction** — do not substitute a generic
Tailwind/shadcn look.

**Dark theme.** `:root[data-theme="dark"]` in `globals.css` overrides the tokens that change. Use
the semantic ones in components: `bg-surface` (never `bg-white`), `text-heading` / `bg-hero` for
forest as text / as a fill, `text-on-lime` on lime, `bg-series-*` for meters and chart colours.

`app/globals.css` — Tailwind v4 CSS-first theme:

```css
@import "tailwindcss";

@theme {
  /* surfaces */
  --color-ink: #0b0e14;
  --color-ink-2: #11151d;
  --color-ink-3: #161c27;
  --color-line: #232c3a;
  /* text */
  --color-paper: #e6edf3;
  --color-paper-dim: #8a939e;
  --color-paper-faint: #586069;
  /* accents */
  --color-green: #3fb950;   --color-red: #f85149;    --color-amber: #e3b341;
  --color-blue: #58a6ff;    --color-purple: #a371f7; --color-teal: #39d3c6;
  /* semantic aliases used across the app */
  --color-gold: #3fb950;    /* primary action */
  --color-gold-soft: #56d364;
  --color-jade: #3fb950;    /* income   */
  --color-clay: #f85149;    /* expense  */
  --color-sky: #58a6ff;     /* saving   */
  --color-plum: #a371f7;    /* invest   */
  --color-sand: #e3b341;    /* transfer */

  --font-display: var(--font-jetbrains), ui-monospace, "SFMono-Regular", monospace;
  --font-mono: var(--font-jetbrains), ui-monospace, monospace;
  --font-sans: var(--font-hanken), ui-sans-serif, system-ui, sans-serif;
}
```

Also define:

- `:root { color-scheme: dark }`; `html { height: 100% }`; `body { min-height: 100% }`.
  **Use `min-height`, not `height`, on body** — a fixed-height flex body caps its children and
  breaks sticky headers past one screen.
- `.bg-atmosphere` — `position: fixed; inset: 0; z-index: -2`, three layered
  `radial-gradient`s (green 7%, blue 5%, purple 4%) for a subtle glow.
- `.bg-grain` — `position: fixed; inset: 0; z-index: -1; opacity: .035`, an inline SVG
  `feTurbulence` fractal-noise data-URI at `170px` tile.
- `@layer components`: `.label` (font-display, 10px, uppercase, `tracking-[0.16em]`, paper-dim),
  `.card` (`rounded-xl border border-line/70 bg-ink-2`), `.field`
  (`w-full rounded-lg border border-line/80 bg-ink-3 px-4 py-3 text-paper focus:border-green/60`).
- `.hr-dash` — 1px dashed top border in a `color-mix`'d line color.
- `summary { list-style: none }` + hide `::-webkit-details-marker`; `details[open] > summary .chevron { transform: rotate(90deg) }`.
- Animations: `@keyframes reveal` (fade + 12px rise, `.55s cubic-bezier(.2,.7,.2,1)`), `.stagger > *`
  with `nth-child(1..10)` delays 0.03s→0.48s, `@keyframes pop` for toasts. Wrap all of it in
  `@media (prefers-reduced-motion: reduce) { animation: none }`.
- `.safe-top` / `.safe-bottom` → `env(safe-area-inset-*)`.
- Strip number-input spinners.
- **Privacy mode** (see §9.4): under `.amounts-hidden .privacy-scope .tabular-nums:not(input)`,
  set `color: transparent; position: relative` and overlay `::after { content: "••••"; position: absolute; inset: 0 }`
  right-aligned by default, with `.priv-left` / `.priv-center` modifiers. Because the real text
  stays in flow and only turns transparent, **containers never change size**. CSS-only so it
  applies before paint. The `:not(input)` is load-bearing: an `<input>` cannot render `::after`
  content, so masking one blanks the field entirely (invisible amount in the edit sheet) —
  form inputs are always exempt.

`app/layout.tsx` (root): load both Google fonts with `variable` + `display: "swap"`; set metadata
(title "Atlas", manifest, apple-web-app capable, icon set) and `viewport`
(`themeColor: "#0b0e14"`, `maximumScale: 1`, `userScalable: false`, `viewportFit: "cover"`).
Inject the tiny **blocking inline script** `BOOT_SCRIPT` (`lib/preferences.ts`), which adds
`amounts-hidden` to `<html>` before paint (no flash). Render `.bg-atmosphere`, `.bg-grain`,
children, and `<RegisterSW />`.

---

## 7. Formatting helpers — `lib/format.ts`

Built on the `LOCALE` / `CURRENCY` constants from §0.1 — never hardcode a locale string at a
call site.

```ts
formatRupiah(n)       // "Rp 7,761,691" — Intl currency, narrowSymbol, 0 fraction digits
formatNumber(n)       // "7,761,691"    — Intl decimal, no symbol
formatRupiahShort(n)  // compact: "Rp 7.8M" | "Rp 950K" | "Rp 1M" | "Rp 1.2B"
monthName(m)          // 1..12 → "January".."December"
todayISO()            // local-time YYYY-MM-DD (offset-corrected, NOT toISOString on raw Date)
formatMonth(iso)      // "Mar 2026"
formatMonthShort(iso) // "Mar '26"
formatDateShort(iso)  // "5 Jun"
```

Use `currencyDisplay: "narrowSymbol"` so IDR renders as `Rp` rather than the verbose `IDR`. If a
runtime lacks narrow-symbol data for IDR, fall back to formatting the number plainly and
prefixing `"Rp "` yourself — never ship `"IDR 7,761,691"`.

Compact units are **`K` / `M` / `B`** (thousand / million / billion). Two details that matter:

- Thresholds sit at **999.5 × unit**, not 1000 × unit, so a value that rounds up (e.g. 999,900)
  carries into the next unit as `"1M"` instead of overflowing its own as `"1000K"`.
- One decimal, with a trailing `.0` dropped so 1,000,000 renders `"1M"` and not `"1.0M"`.

Month names come from a hardcoded English array, not `toLocaleDateString` — it keeps the output
stable regardless of server locale, and `monthName()` is called in tight render loops.

---

## 8. Library modules (`lib/`)

All start with `import "server-only"` **except** `format.ts`, `types.ts`, `txnForm.ts`, `auth.ts`.

### `lib/types.ts`
Shared TS types + constants (no server imports — client components use it):
`CategoryKind`, `TxnType`, `Wallet`, `Category`, `Transaction`, `WalletBalance`, `BudgetPeriod`,
`BUDGET_PERIODS`, `EffectiveBudget`, `PaylaterProvider`, `PaylaterItem`, `PaylaterPayment`,
`ForexAccount`, `ForexTransaction`, `Loan`, `LoanPayment`, `LoanCollection`, plus:

```ts
export const TYPE_TO_CATEGORY_KIND: Record<TxnType, CategoryKind | null> = {
  expense: "expense", income: "income", saving: "saving", investment: "investment",
  transfer: null,
  withdrawal: null, // draws from saving OR investment — handled specially in the form
};
export const TXN_TYPES = [
  { value: "expense", label: "Expense" }, { value: "income", label: "Income" },
  { value: "saving", label: "Saving" },   { value: "investment", label: "Invest" },
  { value: "transfer", label: "Transfer" }, { value: "withdrawal", label: "Withdraw" },
];
```

### `lib/txnForm.ts`
`parseTransactionForm(formData) → { row?, error? }`. Pure, shared by Add and Edit. Validates:
amount > 0; date present; category required for expense/income/saving/investment/withdrawal
(with type-specific error copy: *"Choose where it's going."*, *"Choose which savings to withdraw from."*);
source wallet required for expense; dest wallet required for income & withdrawal; both wallets for
transfer **and they must differ**. Then **normalizes**: `category_id` null for transfer;
`source_wallet_id` null for income & withdrawal; `dest_wallet_id` only for transfer/income/withdrawal.

### `lib/data.ts`
Central read layer.
- `nextMonthKey` / `prevMonthKey` — pure `YYYY-MM-01` arithmetic.
- `getOpeningMonth()` — resolves the opening month, cached per request:
  1. `app_settings.opening_month` if set;
  2. else the earliest `month` present in `wallet_balances`;
  3. else the month **before** the earliest transaction (so opening balances precede all activity);
  4. else the current month.
  When it falls through to 2–4 it **persists the result** to `app_settings.opening_month`, so the
  value is decided exactly once and never drifts afterwards.
- `getOpeningBalances()` — reads `wallet_balances` at that month.
- `deriveWalletBalances(monthKey)` — opening + `Σ monthly_wallet_delta where month <= monthKey`.

> The opening month is a **read key** (opening balances are no longer edited in the UI; existing
> rows stay). Resolve it in
> one helper and use that everywhere; two call sites disagreeing about which month is "opening"
> silently corrupts net worth.
- `getWallets(includeArchived)`, `getCategories(includeArchived)` (defaults `period`/`is_installment`
  so the app works pre-migration), `walletMap()`, `categoryMap()`.
- `getMonthTransactions`, `listTransactions(filter)` (default limit 200), `getTransaction(id)`.
- `getBudgetsForMonth(monthKey)` — implements §3.4 for budgets. Order recurring rules
  **ascending by effective_from** so the last write into the Map wins. Tolerate error code
  `42P01` (table not migrated).
- `getPaylaterItems / getPaylaterPayments / getPaylaterProviders / getLoans / getLoanPayments`.
- `getAllTransactions()` — the whole ledger, oldest id first, for the Review page.
- `getSavingsBuckets(asOf?)` — cumulative per-bucket `contributed`/`withdrawn`/`balance`. Uses
  **active categories only**, so an archived bucket (e.g. a legacy "Forex Yen") can't double-count
  against the Forex module.
- `getYearTransactions(year)`, `getDataYears()`.

> **Pagination is mandatory** on every full-ledger read: PostgREST caps responses at 1000 rows.
> Loop `for (let from = 0; ; from += 1000)` with `.order("id").range(from, from + 999)` and break
> when a batch is short. `deriveWalletBalances` is the exception — the delta table is tiny.

### `lib/settings.ts`

**This module is the single point where the app decides which category an automated transaction
uses. No category name may appear anywhere else in the codebase.** Not in an action, not in a
page, not in a migration. Everything resolves through `app_settings` by **id**.

```ts
export const CATEGORY_SETTINGS = [
  { key: "cat_loan",           label: "Loan collection",       kind: "income" },
  { key: "cat_stock",          label: "Stock holding",         kind: "investment" },
  { key: "cat_stock_profit",   label: "Stock realized profit", kind: "income" },
  { key: "cat_stock_loss",     label: "Stock realized loss",   kind: "expense" },
  { key: "cat_stock_dividend", label: "Stock dividend",        kind: "income" },
  { key: "cat_bond",           label: "Bond holding",          kind: "investment" },
  { key: "cat_bond_coupon",    label: "Bond coupon",           kind: "income" },
  { key: "cat_forex",          label: "Forex holding",         kind: "investment" },
  { key: "cat_forex_profit",   label: "Forex realized profit", kind: "income" },
  { key: "cat_forex_loss",     label: "Forex realized loss",   kind: "expense" },
]; // each also carries a `help` string shown on the Settings page

export const WALLET_SETTINGS = [
  { key: "wallet_stock", label: "Default stock wallet" },
  { key: "wallet_bond",  label: "Default bond wallet" },
];
```

Each category key also carries a default `name`, used only while the key has no mapping.
Wallet keys (`wallet_stock`, `wallet_bond`, `wallet_crypto`, `wallet_etf`) hold the wallet each
trade form **used last**: written after a successful trade, preselected next time. No page edits
either set.

#### API

```ts
getSettings(): Promise<Record<string, string>>          // tolerate 42P01
getSetting(key): Promise<string | null>

// Read path — pure, no writes. Returns null when unmapped or when the mapped id is stale.
mappedCategoryId(settings, cats, key): number | null
mappedWalletId(settings, wallets, key): number | null

// Write path — used inside server actions.
resolveCategoryId(key): Promise<number | null>       // fills a missing mapping
ensureCategory(kind, name): Promise<number | null>   // reuse by name and kind, else create
rememberWallet(key, walletId): Promise<void>         // never fails the trade
```

`resolveCategoryId(key)` returns an existing mapping untouched. When the key is unmapped, or its
id points at a deleted category, it reuses the category with the key's default name and kind
(ignoring case) or creates it, saves the mapping and returns it. It returns `null` only when the
database refuses; the action then writes **nothing** (`categoryError(key)`). Mapped categories
show under "Automatic" on the Categories page.

Read paths never create: `mappedCategoryId` returning `null` means the dashboard skips the loan
auto-budget row and the cashflow page omits that line.

`saveSettings` currently filters out empty values, which makes a mapping impossible to *clear*.
Fix that: write every submitted key, deleting the row when the value is blank.

### `lib/stocks.ts`
`StockTrade`, `StockTarget`, `StockTargetMonth`, `MonthStockTarget`, `StockDividend`,
`StockHolding`, `StockPortfolio` types + queries. Key pieces:
- `getStockTargetsForMonth(monthKey)` — §3.4 resolution, returns `source: "month" | "base"` and
  `hasBase` so the UI can offer "revert to base".
- `getLiveStockPrice(ticker)` — Yahoo Finance
  `https://query1.finance.yahoo.com/v8/finance/chart/{TICKER}{EXCHANGE_SUFFIX}?interval=1d&range=1d`,
  a `Mozilla/5.0` UA, `next: { revalidate: 600 }`. Read
  `chart.result[0].meta.regularMarketPrice`. **Return `null` on any failure** — never throw.
  `EXCHANGE_SUFFIX` is an exported constant defaulting to `".JK"` (Jakarta / IDX, which is what
  an IDR portfolio implies); expose it as a constant rather than inlining it so another market
  is a one-line change.
- `stockPositions(trades)` / `stockPosition(trades, ticker)` — **pure**; lots held, cost basis
  and average per lot from the chronological walk (§3.5). Shared with the sell path in the
  action so a disposal is priced off the same numbers the portfolio shows.
- `getStockPortfolio(asOf?, livePrices = true)` — aggregate the SELL side per ticker for
  `proceeds`/`realizedPl`, but take `lots`, `costBasis` and `avgPerLot` from
  `stockPositions` and keep only `lots > 0`. `avgPerShare = avgPerLot / 100`,
  `value = lots × 100 × price`. Fetch prices in parallel.
  There is deliberately **no lifetime-buys `invested` field**: a sell takes cost out at average
  (§3.5), so `costBasis` IS the money invested, and a second figure that stops matching
  `avgPerLot × lots` the moment anything is sold only looks like a bug. Recover it as
  `costBasis + proceeds − realizedPl` if it is ever wanted.
  `livePrices=false` for past-year snapshots. Report `missing` tickers separately and exclude them
  from `pricedValue`/`pricedCost` so P/L is never computed against a partial set.

### `lib/bonds.ts`
`getBondTrades()` (coerce `units` to Number — numeric comes back as string) and
`getBondPortfolio(asOf?)` → per-bond `units`, `invested` (principal still in) and
`coupons = Σcoupon`, plus totals. Sorts oldest-first before walking (the reader returns
newest-first) and disposes at **average cost** like every other investment module (§3.5):
a sale takes principal out in proportion to its units, never at the price it fetched, so an
off-par sale can neither strand a remainder nor go negative and a redeemed bond keeps only
its coupon history.

### `lib/crypto.ts`
`CryptoTrade`, `CryptoHolding`, `CryptoPortfolio` types + queries. The stocks module with
fractional quantity — coins, not whole lots — and no dividends or targets. Key pieces:
- `getCryptoTrades(asOf?)` (coerce `units` to Number — numeric comes back as string).
- `getLiveCryptoPriceUsd(symbol)` — the same Yahoo chart endpoint the stocks module uses, with
  `QUOTE_SUFFIX = "-USD"`. Crypto only quotes against a handful of fiats there: `BTC-IDR` 404s
  where `BTC-USD` does not, so coins are priced in USD. **Return `null` on any failure.**
- `getLiveCryptoPrice(symbol)` — that price × `getForexRate("USD")`, in IDR. A missing rate is
  `null`, never `0` — a coin priced at nothing would silently wipe out the portfolio's value.
- `getCryptoPortfolio(asOf?, livePrices = true)` — aggregate the SELL side per symbol for
  `proceeds`/`realizedPl`, but take `units`, `costBasis` and `avgPerUnit` from
  `cryptoPositions` and keep only `units > DUST`. No lifetime-buys `invested` field, for the
  reason the stocks module gives. `value = units × price`. One rate lookup for
  the whole portfolio, prices in parallel. `missing` symbols are excluded from
  `pricedValue`/`pricedCost`, as with stocks.
- `cryptoPositions(trades)` / `cryptoPosition(trades, symbol)` — **pure**; units held, cost
  basis and average cost from the same chronological walk the stocks module does (§3.5),
  shared with the sell path in the action. Units are reported raw so selling a dust remainder
  still matches, but a dust position is priced at zero rather than cost ÷ dust.
- `DUST = 1e-8` — fractional units never land exactly on zero, so "still held" and "can you
  sell this much" are tolerances rather than `> 0` comparisons.

### `lib/etf.ts`
US-listed ETFs held at one or more **brokers** (`etf_accounts`), each keeping its own **USD
cash**. There is deliberately no USD wallet: `wallets` and the whole ledger stay integer rupiah.
Everything inside a broker is in USD, and the ledger only sees money crossing the border —
a top-up (rupiah in at the rate the user enters) and a withdrawal (USD back to a wallet).
- `etfBook(trades)` — **pure** chronological walk of one broker. Tracks USD cost per holding
  (for USD P/L) **and** the rupiah cost of every dollar, cash and holdings alike: a buy moves
  the average rupiah cost of the cash it spends into the holding, a sell moves the holding's
  rupiah cost back into cash in proportion, and a dividend enters cash at **zero** rupiah cost.
  Rupiah cost is therefore conserved inside the broker and leaves only through a withdrawal,
  so it always equals the broker's share of the `cat_etf` bucket.
- `withdrawalCost(book, usd)` — the rupiah cost a withdrawal takes out; the action books that
  as the `withdrawal` and the rest as P/L — gains, dividends and the rate move together.
- **Dividends are USD income, not ledger income.** They are totalled per ticker in USD; booking
  IDR income as well would count them twice, since the withdrawal already recognises them.
- `getEtfPortfolio(asOf?, livePrices = true)` — Yahoo quotes under the bare ticker (no suffix),
  one `getForexRate("USD")` for the rupiah reference. Unpriced tickers go to `missing`.

### `lib/creditCards.ts`
A card's terms live in `credit_cards` (1:1 with a wallet: limit, statement day, due day,
interest %/month, minimum % and floor, optional installment provider, plus the issuer terms
`admin_fee_pct`, `min_covers_charges`, `late_fee`). **No bill is stored** — everything is
derived from the card wallet's ledger rows, so editing a purchase in History reprices every
bill it falls in. `CARD_PRESETS` (`lib/types.ts`) fills a new card from **Bank standard**
(Bank Indonesia's rules: 1.75%/month, minimum 5% but at least Rp 50,000, late fee 1% capped at
Rp 100,000) or **Honest** (honest.co.id FAQ: 1.75%, minimum = highest of 5% / interest + admin
fee / Rp 20,000, a personalised 0–6.49% monthly admin fee refunded when the bill is paid in
full on time, no late fee).
- `cardMoves(walletId, txns)` — the balance rule (§3.3) from the card's side, sign flipped:
  money leaving the wallet is owed, money arriving pays it down.
- Statement dates clamp to short months; the due date is the first `due_day` after the
  statement. Bills are derived oldest first, each from the one before. A bill covers (previous
  statement, statement]; its `balance` is what was owed at the end of the statement date **plus
  the interest and fees the bank adds that day** — the recorded figures (`cat_card_interest`,
  `cat_card_fee` in the cycle) or, until one is recorded, the estimate. `principal` is the
  balance less unpaid interest and fees (payments settle charges first); the admin fee is
  `admin_fee_pct` of it. It is `full` / `minimum` / `due` / `missed` by what was paid through
  the due date.
- `minimumFor(card, statement, charges, extra)` — highest of `min_pct` of the statement + extra,
  charges + extra (only with `min_covers_charges`), and `min_floor`; capped at the statement.
  `extra` = a missed minimum carried forward + anything over the limit. Checked against Honest's
  three examples.
- `interestOnNextBill` — once a bill is not cleared, interest runs daily (`rate × 12 / 365`) on
  each of its purchases from the posting date through the statement date, then on the balance
  owed at the end of every day through the next statement date (both ends count; a payment
  lowers that day's balance), rounded **down**. A bill whose predecessor already revolved skips
  the backdated part — the bank charged it then. Before the due date it assumes exactly the
  minimum is paid on the due date. Matches Honest's two worked examples to the rupiah
  (Rp 23,013 and Rp 14,728).
- A refundable admin fee is carried as an estimate and **recorded only if it sticks** (the bill
  was not paid in full on time); paying a statement in full leaves the fee as card credit, which
  is exactly what the refund does. "Owed now" counts estimated charges, less a refunded admin fee.
- `minimumOnlyPayoff` — month-by-month approximation of paying only the minimum with no new
  spending, interest and admin fee together; null when it never pays off (or takes 100+ years —
  at Honest's terms, any admin fee above ~3.5%).
- Interest and fees are **estimated, never booked**: the user records the bank's figures (an
  `expense` charged to the card), and the page nudges while an estimate is standing in.

### `lib/forex.ts`
- `FALLBACK_RATE = { JPY: 110 }`.
- `getForexAccounts` / `getForexTransactions` / `getForexTxnByTxnId(txnId)` (lets the history
  editor detect a forex row), `getForexAddOptions()` (accounts + average cost for the Add sheet),
  `getForexSpendCategories(txnIds)` (txn id → category for spend rows).
- `forexAvgCost(txns)` — **pure**, takes only `direction|idr|units|occurred_on`. Sort chronologically;
  buys add units + cost; sells remove cost proportionally (`cost -= cost * sold/units`). Returns
  `cost / units`, or 0 with no history.
- `forexUnitsAt(monthKey)` — current balance minus every move **after** that month.
- `getForexRate(currency)` — `https://open.er-api.com/v6/latest/{CUR}` → `rates.IDR`,
  `next: { revalidate: 3600 }`, falling back to `FALLBACK_RATE`. Reference only.

### `lib/snapshot.ts`
`gatherSnapshot(year)` → one `Snapshot` object with that year's flows, year-start and year-end
net worth, all transactions, and holdings **as of year-end** (`cutoff = ${year}-12-31`,
`endMonth = ${year}-12-01`). Skip live stock prices unless it's the current year.
`trackedTotal = netWorth + savingsTotal + forexTotal + loansOutstanding − paylaterRemaining`.

---

## 9. Shared components (`components/`)

### 9.1 `TxnFields.tsx` (client) — the heart of data entry
Controlled fields shared by Add and Edit; **all values submitted through hidden inputs**, so the
parent only needs `<form action={…}>`.

- Horizontal scrolling **type pill row** — each type gets its own accent background when active
  (`expense`→clay, `income`→jade, `saving`/`withdrawal`→sky, `investment`→plum, `transfer`→sand).
  Switching type clears the category.
- **Hero amount card**: `Rp` prefix + a borderless centered numeric input. It formats with
  thousand separators live (`e.target.value.replace(/\D/g, "")` into state, `formatNumber()` out),
  and **scales its own font size down** as the number grows (42→36→30→25→21px by character count)
  inside a **fixed-height slot**, so the card never resizes.
- **Category chips** — filtered by `TYPE_TO_CATEGORY_KIND[type]`; for `withdrawal`, show
  saving **and** investment categories. Section label changes: "Category" / "Goes to" / "Take from".
- **Wallet chips** — label changes: "Paid from" (expense) / "Received in" (income, withdrawal) /
  "From wallet". Transfers render two separate From/To chip groups.
- Description input (labeled "Note" for saving/investment/withdrawal) and a native date input.
- `persist` prop (Add only): on mount, reset the date to today and restore
  `{ type, sourceWalletId, destWalletId }` from `localStorage.ft_last`; write it back on change.
  Never persist amount/description/category.

### 9.2 `BottomNav.tsx` (client)
Sticky bottom nav, `bg-ink/85 backdrop-blur-xl`, five slots:
Home (`/dashboard`) · History · **Add** · Budget (`/more/budgets`) · More.
"Add" is a **raised 64px green circle** pulled up `-mt-7` with `ring-4 ring-ink` and a green glow
shadow. Active tabs get a green pill background + green label. Inline SVG icons.

### 9.3 `MonthSwitcher.tsx` / `DaySwitcher.tsx` (client)
- `MonthSwitcher` — ‹ Month / Year › ; pushes `?m=YYYY-MM-01` (merging extra `params`) inside a
  `useTransition`, dimming to 50% while pending.
- `DaySwitcher` — big arrows step the **month** (jumping to day 1); a smaller row below steps
  ±1 day and shows `"Mon, 5"` with an invisible full-size `<input type="date">` overlaid for
  tap-to-pick. **All day math in UTC** (`Date.UTC`) so it never drifts across timezones.

### 9.4 `PrivacyToggle.tsx` (client)
Eye / eye-off button that toggles `amounts-hidden` on `<html>` for the session
(`sessionStorage.ft_hide_amounts`). Whether the app opens masked is `localStorage.ft_hide_on_open`. Pairs with the CSS in §6 and the no-flash script in the root
layout. Any page that should be maskable wraps its content in `.privacy-scope`, and each masked
number carries `tabular-nums` plus optionally `priv-left` / `priv-center`.

### 9.5 Others
- `MoneyInput.tsx` — a named input that formats thousands as you type. Server actions strip
  separators with a shared `digits()` helper.
- `SubmitButton.tsx` — uses `useFormStatus()` to auto-disable + dim while its form action is in
  flight; `label` prop sets both `aria-label` and `title` for icon-only buttons.
- `RefreshOnFocus.tsx` — `router.refresh()` on mount and on `focus` / `visibilitychange`.
- `SortableList.tsx` — controlled pointer drag list (handle only, auto-scroll, arrow keys).
- `Reorderable.tsx` — the explicit "Reorder" mode around it: drag handle + "To top", one save on Done,
  optimistic order, error and restore if the save fails. Used by categories, groups and wallets.
- `icons.tsx` — shared stroke-`currentColor` SVGs: Pencil, Trash, Check, Chart, ChevronUp/Down,
  Grip, Eye, EyeOff.
- `RegisterSW.tsx` — registers `/sw.js`.
- **Every expand/collapse animates.** `DetailsMotion.tsx`, mounted once in the app layout,
  takes over summary clicks on every `<details>` and animates its height with the Web
  Animations API (the CSS `::details-content` route is Chromium-only, and this is a phone
  app); a tap mid-animation reverses it, `.is-closing` turns the chevron back with the tap,
  and `data-no-motion` opts a `<details>` out. `Collapse.tsx` is the same for React-state
  panels: use `<Collapse open={…}>` instead of `{open && …}` — it slides via
  `grid-template-rows` and unmounts only after closing. Both stand aside under
  `prefers-reduced-motion`.

---

## 10. Routes — build every one of these

```
app/
  layout.tsx              root: fonts, metadata, viewport, atmosphere, no-flash privacy script
  page.tsx                redirect → /add
  global-error.tsx        root error boundary
  globals.css
  login/page.tsx          client, useActionState
  login/actions.ts        "use server" — verify password, set cookie, redirect /add
  snapshot/route.ts       GET ?year= → .xlsx download (runtime "nodejs")
  (app)/
    layout.tsx            max-w-md column, sticky header, BottomNav
    loading.tsx  error.tsx
    add/                  page.tsx · AddForm.tsx · actions.ts
    dashboard/            page.tsx · StatsTabs · InstallmentsTab · SavingInvestmentTab · SpendBreakdown
    history/              page.tsx · HistoryClient.tsx · actions.ts · [id]/{page,EditForm,ForexEditForm}
    charts/               page.tsx (Review)
    savings/page.tsx      redirect → /dashboard?tab=saving
    balances/page.tsx     redirect → /more/wallets
    stocks/               page.tsx · actions.ts (trades are recorded from the Add sheet: components/AddTradeForm.tsx)
    stocks/targets/       page.tsx · StockTargetRow.tsx
    bonds/                page.tsx · BondTradeForm.tsx · actions.ts
    crypto/               page.tsx · actions.ts
    backup/page.tsx
    more/                 page.tsx · ManageRow.tsx · actions.ts   ← the big action hub (~940 lines)
    more/budgets/         page.tsx · BudgetRow.tsx
    more/cashflow/page.tsx
    more/categories/      page.tsx · CategoryTabs · CategorySheet · CategoryControls · AddForms · GroupList
    more/wallets/         page.tsx · WalletList · AddWalletForm · MatchBalanceForm
    more/providers/       page.tsx   ← redirect to /more/paylater
    more/paylater/providers/  page.tsx · ProviderManager (list, add, rename, archive, Reorder)
    more/paylater/        page.tsx · PaylaterToggle · PaylaterEdit · PaylaterMonths · PaylaterPayGroup
    more/loans/           page.tsx · PersonCard · LoanDetail · GotPaidForm · AddLoanSheet
    more/forex/           page.tsx · ForexForms (ForexAddCurrency) · actions (convertForex, spendForex)
    more/settings/page.tsx
```

Every data page sets `export const dynamic = "force-dynamic"`.

### `(app)/layout.tsx`
`mx-auto max-w-md min-h-dvh flex flex-col`. Sticky header (`z-30`, `bg-ink`, `safe-top`) with the
app icon + lowercase "atlas" wordmark linking to `/dashboard`, and an "Account" pill linking to
`/more`. Then `<main class="flex-1 px-4 pb-4">` and `<BottomNav />`.

> **Do not put `backdrop-blur` on the sticky header.** A sticky element that also has a
> `backdrop-filter` silently stops sticking in Chromium. Use a solid `bg-ink`. (The bottom nav is
> not sticky-critical, so it may blur.)

### `/login`
Centered card: 80px icon, giant lowercase `atlas` wordmark, `label`-styled "Financial Tracker"
with `letterSpacing: .34em`, tagline, a single password field, and an "Unlock" button.
`useActionState` shows `state.error` ("Wrong password.") and a pending "Unlocking…" state.

### `/add`
Server page loads wallets + categories + `todayISO()`. `AddForm` (client) wraps `TxnFields` in a
`<form action={formAction}>` driven by `useActionState`. On success the action returns
`{ ok, nonce: Date.now(), savedLabel }`; the form **remounts `TxnFields` via an incrementing
`key`** to clear it, and shows a floating pill toast (`.pop` animation) for 1.6s.

### `/dashboard` — the Stats home (largest page)
Day-scoped via `?d=YYYY-MM-DD` (default today). The selected day's **month** drives every monthly
section. Loads ~15 sources in one `Promise.all`. Three tabs (`StatsTabs`, client, instant switch —
all three panels are server-rendered and passed as props):

**Overview tab**
1. **Net worth hero** — `Networth · end of day`, computed as start-of-month balances
   (`deriveWalletBalances(prevMonthKey)`) plus this month's moves up to and including the selected
   day. Shows the day's ▲/▼ delta, a two-row per-wallet grid with exact amounts that scrolls sideways (one row for 1–2 wallets), and — if any forex holdings — a
   separate "Forex · in IDR" block (units as of that day, the day's unit change, live rate,
   explicitly labeled *separate* from net worth). Credit card debt is subtracted from the headline
   (and the sparkline and day delta) and named on its own line; the wallet grid leaves cards out.
   Corner controls: `PrivacyToggle` + a Review link.
   Empty state links to `/more/wallets`.
2. **Spent this day** — a `<details>` whose summary is the day's total spend (plus income earned)
   and which expands into the day's expense list.
3. **Daily budgets · today** — for every category with `period === "daily"`, a clickable row with
   an SVG **progress ring** showing `%` used (green < 80, amber 80–100, red > 100), amount left or
   over, expanding into that day's matching transactions.
4. **Income & expense · {Month}** — three stat cards (Income / Expense / Net) for the whole month.
5. **Budget vs actual** — three cards (Expense limits, Income targets, Saving targets). Convert
   every cadence to a **monthly equivalent** (`daily × 30.4`, `weekly × 4.345`, `yearly ÷ 12`) so
   the panel reads consistently whichever day is selected. Each card shows counts
   (`N over / N near / N on track`, or `N of M met` for targets), a total bar, then rows sorted by
   `%`. Expense rows below 80% collapse behind "Show all (N on track)"; target kinds list all.
   Each row expands into its transactions. Installment categories are **excluded** (they're fixed
   and non-actionable — track them on the Installments tab). The loan-collection category gets an
   **`auto` badge** and its budget is the total expected to collect that month.
6. **Where it went · {Month}** — `SpendBreakdown` (client): an SVG **donut** of expenses by
   category (top 8 + "Other") over a legend. Tapping a slice or row isolates it — its slice stays
   lit, others dim to 20%, the donut center swaps to that category's name/amount/% and its
   transactions expand inline.

Providers are managed from a "Providers" link at the bottom of Installments; both "+ Add installment"
and the paylater loan form can create one inline ("+ New provider", `createProvider`).

**Installments tab** — this month's active installments grouped by provider (provider `sort_order`;
no-provider items fall into a trailing "Other"), with per-group total / paid / owed.

**Saving & Investment tab** — monthly stock buy targets with per-ticker progress bars
(`bought / target lots`, `✓ met` badge, estimated `Rp/mo` using the target's speculative price or
the ticker's all-time average buy price), plus this month's net saving/investment contributions
(withdrawals subtract) as Saved/Invested totals and per-bucket bars.

### `/history`
Server page loads the month's transactions (limit 1000) + all categories/wallets (archived
included, so old rows still resolve names). `HistoryClient` does **all filtering client-side**:
- A precomputed `searchIndex` per transaction (note + category + wallets + amount, raw *and*
  formatted) so typing is a single substring check.
- Type filter, category filter (options = categories present this month, plus the active selection
  so a filter keeps working across months).
- Filters persist in `sessionStorage.ft_history_filters`. **Restore first, then start persisting** —
  guard writes behind a `hydrated` flag or StrictMode's double-invoked effects wipe the saved value.
- Per-type sign/color prefixes: expense `−` clay, income `+` jade, saving/investment `→`,
  withdrawal `←` sky, transfer neutral. Meta line differs per type
  (`transfer: "From → To"`, `withdrawal: "Bucket → Wallet"`, etc.).
- **Bulk select mode** ("Select", "Done", or long-press a row): rows of any type, plus "Select
  day" on each day header. Forex legs and balance adjustments can't be selected. `BulkBar` covers
  the tab bar (`html[data-selecting] nav`) with count, total and Date | Wallet | Category | Delete;
  each opens a `PickerSheet`. Wallet writes the slot each row already uses (off if a transfer is
  selected); Category needs one type. Date, wallet and category changes toast with Undo (6s);
  delete asks first and has no Undo.
- Writes: `bulkPatchTransactions` (one patch per row) and `bulkDeleteTransactions`. Rows sharing
  a patch are one UPDATE (atomic). Differing patches (previous/next day, mixed wallet slots, undo)
  are several UPDATEs with a best-effort restore on failure: `id` is `generated always`, so an
  upsert can't do it, and a truly atomic version would need an RPC (a migration).

`/history/[id]` — loads the transaction *and* checks `getForexTxnByTxnId`. If it's a forex-booked
row, render `ForexEditForm` (edit direction/currency/wallet/IDR/units/date — the action fully
reverts and re-books, since a sell's cost basis depends on the rest of the log); otherwise
`EditForm` (reuses `TxnFields`). Save/delete `redirect()` back to `/history?m=<that row's month>`
so you land where you were, not on the current month.

### `/charts` — "Review"
Server-rendered semester review (expanders are `<details>`; the one client component is
`CategoryDetail.tsx`, the panel of an opened category: each month column is a button that swaps the
list from the range's 5 biggest transactions to that month's 5, and tapping it again swaps back). Range comes from
`?from=YYYY-MM&to=YYYY-MM`, default the current calendar semester, clamped by `clampRange` to the
first month after `opening_month` through the current semester. Arrows step by semester; "Other
range" is a GET form. `lib/reviewData.ts#getReviewInput` reads the rows, `lib/review.ts` (pure,
tested by `scripts/test-review.mjs`) does the maths.

- **Total worth** = wallets (cards negative) + saving buckets + stocks/ETF/crypto/forex at average
  cost + money owed to you − unpaid installments. Only this page shows it.
- **Past days are estimates** (marked `≈`): installments have no purchase date and loans no
  creation date, so each counts from the month of its first scheduled payment. Today counts all.
- Investment categories mapped to a trade log (`cat_stock/crypto/etf/forex`) are valued from the
  log, not the ledger bucket. Money invested under a since-removed category counts as savings until
  an unlinked Forex buy (`txn_id` null) claims it.
- **Why it changed**: Earned (no loan collections or forex rows) − everyday spending − new
  installment purchases (lent-on items excluded) − trading losses + Other (the remainder).
- **Where it went**: everyday = expenses except installment payments, lending and losses. Compared
  with the previous period of the same length, same number of days while in progress; no
  comparison if the records don't cover it. Budget status is over/within by month.

### `/savings` (removed)
The standalone Savings page is gone. `/savings` is now only a redirect to
`/dashboard?tab=saving`, so old links and bookmarks still land on the Home **Saving** tab
(`StatsTabs` reads `?tab=saving` as its initial tab). That tab carries the "Set aside" buckets and
the copy that the money is **held outside wallet net worth**. There is no `/more` entry and no
`revalidatePath("/savings")` any more.

### `/balances`
Redirects to `/more/wallets`. Opening balances are no longer editable; to correct a wallet use
**Match real balance** (an Adjustment, below). Existing opening balances are left as they are.

### Adjustments (Match real balance)
An Adjustment is a **one-sided `transfer`** row: positive difference = `dest_wallet_id` set, source
null; negative = `source_wallet_id` set, dest null. `category_id` null, description exactly
`Adjustment` (`lib/adjustment.ts` → `isAdjustment`). No enum value, flag or migration. The delta
trigger, `bumpWallet`, `deriveWalletBalances` and `trackedTotal` already count one-sided transfers,
so wallet balances and net worth include it, while budgets, spend/income charts, category totals,
Spent today, Where it went and expected cashflow (all of which skip transfers) do not. Date must be
after the opening month and not in the future. Booked by `bookAdjustment` (re-checks the balance).

### `/stocks`
Hero leads with what you put in: **Total invested** (cost of everything held), **Dividends
received** and **Realized P/L** (lifetime), plus a small ticker count. Live market value and
▲/▼ unrealized P/L sit in one quiet line below, with the no-live-price warning. There is no trade
form here any more: buys, sells and dividends are recorded from **+ Add → Trade** (same actions,
same rules: lots, total, wallet, opening position). A link card to
`/stocks/targets` showing estimated monthly buying. **Expandable holding cards** per ticker:
lots, avg/share → live price, dividends received (+ % on cost), market value and P/L; expanded:
invested (= cost basis, net of anything sold) / dividends / proceeds / realized P/L, and a merged buy·sell·dividend
timeline (newest first). Then a dividends section (total received, per-ticker breakdown,
deletable list) and a recent trades list (deletable).

`/stocks/targets` — month-scoped (`?m=`). Estimated monthly buying total, an add form (scope
`all`), and a row per ticker showing `bought / target lots`, price source
(`own` speculative / `live` / none), and per-row scope controls (`This month →` / `All months` /
`This month only`) plus "revert to base" when a month override exists.

Target state (no migration, all in `app_settings`, see `lib/stocks.ts` "Target state"):
- `stock_wait:TICKER` = `YYYY-MM-01`: the target is **Waiting** from that month until made Active
  again (the Wait / Mark active button). Waiting lines stay inside `investmentTotal`, so Expected
  cashflow's net is unchanged; the cashflow page just lists them under their own "Waiting" section.
- `stock_below:TICKER` = price per share ("Buy below"). If the target's own price, else the live
  price, is above it, the row says "Waiting, price above Rp X".
- `stock_catchup:TICKER` = month key; months before it are settled for the catch-up prompt.
- **Done this month** is derived (bought lots >= target lots), never stored.
- Catch-up prompt ("Missed Rp X from earlier months. Add it?"): looks back at most 3 months, only
  from the ticker's first buy, and only shows after a buy this month. Add it raises this month's
  lots through the normal `stock_target_months` override; Dismiss just moves the cutoff. Never automatic.
- Removing a target clears all three keys.

### `/bonds`
Portfolio (principal held, coupons received) and a form for buy / sell / coupon. Coupons carry no
units. Deleting a trade removes its ledger row.

### `/crypto`
Hero **Total profit / loss** (realized + unrealized, amount and % against everything bought; a coin with
no live price is left out of the P/L and the %, with a warning), then Total invested (cost basis still
held) and Coins held. Expandable holding cards per coin (units, average cost, live price, value, P/L;
expanded: invested / proceeds / realized P/L and a buy/sell timeline). A **Sold out** list keeps each
fully-sold coin's realized P/L. With nothing held but history the page shows the total from history,
never blank. Recent trades are deletable (inline confirm).

Trades are recorded from **Add > Trade > Crypto** (`components/AddCryptoForm.tsx`, Buy / Sell, with
the same opening-position option) which calls `recordCryptoTrade` unchanged: a sell books the cost
basis back out plus a separate profit or loss row. The total paid or received includes any fee.
`lib/crypto.ts` adds `getCryptoAddOptions()` (symbol suggestions for the Add sheet).

### `/etf`
Hero in USD: USD cash as the big number (rupiah equivalent at the live rate as a quiet line),
cells for dividends received, realized P/L and unrealized P/L (USD; unrealized "—" while nothing
is priced), then a quiet line with total value, rupiah in, rupiah P/L (hidden while any ticker is
unpriced), withdrawal P/L and fees. Holding cards across brokers, a "Sold out" list keeping
realized P/L and dividends, recent activity. **With one broker there is a single "Account" card**
(still deletable); a second broker restores the collapsible per-broker list. Deleting a broker
takes every entry and ledger row with it. A buy is refused beyond the broker's cash; a sell
beyond units held.

USD is topped up or withdrawn on this page; trades are recorded from the **Add sheet**: *Trade → ETF (USD)* records
Dividend (default; only the USD amount is typed, ticker and broker prefilled from the last ETF
entry, date from the sheet header), Buy or Sell. The **Top up / withdraw USD** button under the
hero (`EtfUsdSheet`) opens a bottom sheet with a date and `AddUsdMoveForm`
(rupiah sent or received, USD received or sent, wallet, Top up | Withdraw). The rate is
**derived** (rupiah ÷ USD) and shown read-only; there is no rate, fee or tax input, so
`recordEtfMove` books fee/tax as 0 and the ledger rows are otherwise unchanged. The broker
picker is hidden while one broker exists. The sheet's options come from `getEtfAddOptions()`
(layout, one light query).

### `/more/forex`
Intro "Held separately because rates move." (forex stays out of net worth.) One card per currency:
foreign balance first, average rate paid, today's rupiah value (or "No live rate" when the rate is
0), a one-line gain/loss vs what you paid, and the live rate. A `⋯` menu on each card holds "Set
balance" (a drift fix, books nothing) and the strong "Delete CUR" confirm. An "add currency" modal
takes an ISO code, name, and an optional opening balance **with its IDR cost** (seeded as a
wallet-less opening `buy`). Converting and spending happen from the Add sheet, not on this page.
Finally a month-grouped history log: Buy / Sell / **Spent** (spend rows show category + rupiah value).

**Add sheet > Forex link** (`components/AddForexForm.tsx`, options from `getForexAddOptions`):
- *Convert*: currency, Buy|Sell, rupiah and foreign amounts, wallet, date. The rate is derived
  (rupiah / foreign) and read-only. Same ledger rows and average-cost rules as before.
- *Spend in CUR* (`spendForex`): foreign amount, expense category, optional note, date. Lowers the
  foreign balance (refused beyond it) and books ONE `expense` of `round(units × average cost)` with
  **both wallets NULL** (no wallet is charged), plus a `forex_transactions` row
  `direction='spend'` (text column, no migration) linked by `txn_id`. No FX gain/loss is booked.
- One pool per currency: cash or e-money held in the currency is part of the same balance.
- Consumers: wallet balances / net worth / SQL trigger ignore a null source, so only budgets,
  spend charts, "Where it went" and History see the expense. `forexAvgCost` and the units
  walk-backs already treat any non-buy as an outflow. `trackedTotal` falls by the live value of the
  units spent. `/history/[id]` routes spend rows to `ForexEditForm`, which only offers delete.

### `/more` (index)
A settings list: Expected cashflow, then two collapsible groups —
**Accounts** (Wallets · Credit cards) and **Investment** (Stocks · Bonds ·
Crypto · ETF · Forex), each summary listing what it holds — then Budgets · My Installment ·
Lending · Categories · Review · Settings. Backup snapshot and Log out live in Settings.

### `/more/budgets`
Month-scoped, tabbed by kind (Expense / Income / Saving). Header card shows **Expected cashflow /mo**
= planned income − planned expense − planned saving (monthly-equivalent), with a red warning when
negative. Each row is a `BudgetRow` (client) with an amount input and a **scope picker**
(`This month →` / `This month only` / `All months`; yearly is a single whole-year limit) and an
inline **period select**. Auto categories (loan collection, every installment category) render as
read-only rows with an `auto` badge and their computed value. Explanatory footnotes are part of
the design — keep them.

### `/more/cashflow`
Forward-looking plan for a month: expected net hero, four flow totals (income in; expense, saving,
investment out), and a per-flow line breakdown. Sources: category budgets (monthly-equivalent),
expected loan collection, active installments (by provider category, plus an "Installments · no
provider" line), and stock buy targets priced by their speculative price or a held ticker's live
price. Warn when targets are unpriced and therefore uncounted.

### `/more/categories`, `/more/wallets`, `/more/paylater/providers`
**Categories** show one tab per kind (Expense first). Rows are names only; a tap opens a sheet with
rename, favorite, archive/restore, and **hard delete only when already archived** (FK design makes it
safe: transactions go uncategorized, budgets cascade, paylater unlinks). Below the list: "Add
category" (adds to the current tab), a closed **Automatic** group (ids from
`lib/automaticCategories.ts`: provider and Settings links, installment categories, "Lending"), a
closed **Archived** group with Restore, and a closed **Groups** section. Budget period is edited in
Budgets; `is_installment` is set by providers only.

**Reordering** (categories, groups, wallets, providers) happens only in the explicit "Reorder" mode
(`Reorderable`): drag by handle or "To top", one save on Done, `sort_order` renumbered 0..n writing
only changed rows. Automatic and archived categories keep their slots.

Wallets take a name only and have a ⋯ menu: Match real balance / Rename / Archive. Archived wallets sit in a
collapsed group with Restore; hard delete only when archived with zero history/references.

### `/more/recurring` ("Recurring")
Templates for rent, salary, subscriptions: category, wallet, amount, weekly or monthly, next due
date. `recurring_entries` stores them; the transaction type is the category's kind, so transfers
and withdrawals cannot recur. Date rules live in `lib/recurring.ts` (`npm test`).

- **Nothing books itself.** A due entry waits among the Add sheet's drafts with an editable
  amount, a tick, and Skip. It books on its due date, not the day it was saved.
- **`next_due` is the oldest open occurrence.** Several missed ones surface one at a time.
- **Saving goes through `fn_save_drafts`**, which inserts the rows and advances `next_due` in one
  database transaction, and only if `next_due` still matches — so no occurrence books twice.
- **`due_day` is kept apart from `next_due`**, or the 31st would stay on the 28th after February.
- An entry whose category or wallet is archived or deleted is paused until another is chosen.
- Home shows "Due this week" (overdue plus the next seven days) on today's view only.

### `/more/paylater` ("My Installment")
Month-scoped, built around "what do I owe, is it right, pay it". Month switcher, a summary (owed
this month, already paid, count due), then **one card per provider** (provider sort order, trailing
"Other"): amount due large, rows with item name, "X of Y months left" and this month's amount (paid
rows say so). Under the cards a quiet "Drops to Rp X in <Month>" (`nextDrop` in `lib/paylater.ts`:
the first later month whose scheduled total is lower; hidden if none) and "+ Add installment"
(bottom sheet; not on the global Add button).

- **Check & Pay all** (`PayAllForm`, hidden when nothing is unpaid): tick/untick each unpaid item,
  edit its amount, pick wallet and date, "Pay Rp total". `payPaylaterMonths` books one expense per
  ticked item with the edited amount under the provider's category. The schedule's
  `monthly_amount` is unchanged; already-paid months are skipped; if the payment links fail to
  insert, the expenses are removed again.
- **Item detail** (tap a row, `ItemDetail`): month strip, pay / undo any single month (including
  "already paid elsewhere", no expense), edit, delete with inline confirm.
- Because a booked amount can differ from the schedule, "already paid" (here and on the dashboard
  Installments tab) reads the linked expense (`getPaylaterBookedAmounts`), falling back to
  `monthly_amount` when there is none. No migration.

Sort order for active items: **(1) single-month items first**, then (2) most months still owed,
then (3) shorter total schedule — so a 6-month/1-left ranks above a 12-month/1-left.

### `/more/cards` ("Credit cards")
One section per card (cards whose wallet is archived are hidden). Always visible: the **owed
now** hero with the limit bar and available credit; a quiet line with the interest the next bill
would carry (`book.interestNext`); a card with the **due date**, **Left to clear**, a status
badge and the **Pay the card** sheet (Minimum / Full bill / Everything presets, cash wallets
only); and two actions, **Match to bank** and **Interest or fee** (dated on the statement,
pre-noting the app's estimate). Everything else sits in a closed **Details** fold: the last
bill / since-the-bill cells, the bill itself (balance, minimum, paid, left to clear, fees), the
installments the bank adds on top (read-only), advice and the minimum-only payoff projection,
past bills, recent activity (rows open the edit sheet, §3.1b) and the card's terms with "stop
tracking as a card" (removes only the terms). "Add a card" is a page-level button (creates the
wallet, or adopts an existing one). A collapsible "How are fees calculated?" explains the minimum.

**Match to bank** (`MatchCardForm.tsx`, action `matchCardToBank`): type what the bank says you
owe. The sheet shows Atlas says, the difference, the app's interest/fee estimate and the last 10
rows. "Record it as" is **Interest or fee** (default, only when the bank is above Atlas) or
**Adjustment**. Interest or fee books real expense rows through the same path as the Interest
or fee sheet (interest, fee, or a split, seeded from the estimate), so they count in budgets and
charts. Adjustment is the same one-sided `transfer` row Wallets uses (§ adjustments), dated
today. A difference of 0 disables Record; a negative difference offers Adjustment only.
`owedNow` includes the app's *estimated* interest/fee, so the interest/fee mode is checked
against the ledger-only figure (`pendingEstimates(book)` in `lib/creditCards.ts`: a recorded
interest or fee replaces its estimate), and the action re-reads the book after inserting and
rolls the rows back if the card does not land on the bank's figure.

An **Adjustment never counts as spending or as a payment** in the bill logic (`billAt`,
`unbilled`): it moves the balance and `owedNow` so the card lands on the bank's figure, but stays
out of `charged`, `paid`, `paidByDue` and so out of "Left to clear" / bill status accounting.

Purchases are **not** entered here — they are ordinary expenses from the card's wallet in the
Add sheet. Installments are untouched: still paid on My Installment.

### `/more/loans`
Money **other people owe you**. Hero "Owed to you", then tabs Unfinished / Finished and one card
per person (name + that person's total). Loans stay separate underneath, never merged. A row shows
the amount left, then "X of Y months left" for a monthly plan, otherwise "Last paid …" or
"Nothing paid yet", plus **Got paid**. No due dates or overdue states; a monthly plan is the only
schedule (`loans.deadline` is kept but unused).

**Got paid** (amount, wallet, date) books income under `cat_loan` into `loan_collections`. A plan
prefills what the oldest open month is short. Partials and round-ups are allowed; "left" is summed
per month and floors at 0, so a surplus never reduces later months (`lib/loans.ts`).

**+ Add loan**: *Wallet* books an expense under the "Lending" category (created on first use), with
an optional monthly plan. *Paylater* creates the loan and a linked installment ("for <person>") in
one save; nothing is spent until the installment is paid. The link lives in `app_settings`
(`loan_meta_<id>` = source, plan, expenseTxnId, itemId), so no migration. Editing a loan's amount
or months updates the linked expense or installment; edits made on My Installment do not flow back.

Tap a row for month chips (plans), collection history with undo, edit and delete. Deleting a loan
with `loan_meta` keeps booked history, except that a wallet loan with nothing collected removes its
expense; a paylater loan asks whether to delete the installment too (booked payments stay). Older
loans without metadata still delete their collection income, as before.

Lending does not count in Home net worth (wallets only): a wallet loan lowers it until repaid. The
year snapshot's tracked total and Review's total worth do add money owed to you.

### `/more/settings`
Top to bottom: **Appearance** (System / Light / Dark, `lib/theme.ts`), **Privacy** ("Hide amounts on open", off by default), **Data** (the Backup snapshot
card) and **Account** (Log out). Preferences are per device (`lib/preferences.ts`); nothing here
touches the database. There is no separate account page.

### `/backup` + `/snapshot`
`/backup` lists years with data (always including the current year) linking to
`/snapshot?year=YYYY`. The route handler builds a **multi-sheet `.xlsx`** with `exceljs`:
`Summary` (year flows, year-end status, tracked net total), `Transactions`, `Wallets`, `Savings`,
`Stocks`, `Bonds`, `Crypto`, `Forex`, `Loans`, `Paylater`. Bold header rows, `#,##0` number format on money
columns, bold TOTAL rows. Respond with the buffer,
`Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`,
`Content-Disposition: attachment; filename="finance-snapshot-{year}.xlsx"`, `Cache-Control: no-store`.

---

## 11. Server actions — conventions

All mutations are Server Actions (`"use server"`). There are no API routes except `/snapshot`.

Shared helpers, duplicated per action file (they're 3 lines each, keep them local):

```ts
const digits  = (v) => parseInt(String(v ?? "").replace(/\D/g, "") || "0", 10);
const optInt  = (v) => { const n = parseInt(String(v ?? ""), 10); return Number.isFinite(n) && n > 0 ? n : null; };
const units   = (v) => parseFloat(String(v ?? "").replace(/[^0-9.]/g, "")) || 0;
const monthDate = (v) => { const m = /^(\d{4}-\d{2})(?:-\d{2})?$/.exec(String(v ?? "").trim()); return m ? `${m[1]}-01` : null; };
```

Rules:
- **No action may contain a category name.** Call `resolveCategoryId("cat_stock")` and handle
  `null` by returning an error — never fall back to a literal.
- **Check every required mapping before the first write.** These actions insert several rows
  (cost-basis withdrawal + P/L row + trade row); discovering a failed category halfway through
  leaves a half-booked trade. Resolve everything up front, bail if anything is `null`, then write.
- Every action ends with the `revalidatePath()` calls for **every** page its data feeds
  (e.g. a stock trade revalidates `/stocks`, `/dashboard`, `/history`).
- Actions used with `useActionState` return `{ ok?, error?, nonce?: Date.now(), savedLabel? }`;
  the `nonce` is what lets the client detect a repeat success and reset the form.
- Actions bound to a row use `action={fn.bind(null, id)}`.
- Un-doing an auto-booked action **deletes the linked `txn_id` / `pl_txn_id` rows** before
  deleting its own row.
- `payPaylaterMonths` (bulk) must **skip months already marked paid** so re-running never
  double-books.
- Provider ↔ category stay 1:1: `resolveProviderCategory()` reuses the linked category if it still
  exists, else finds/creates an expense category named after the provider (marking it
  `is_installment`) and links it back. Renaming a provider renames its category (best effort).

---

## 12. PWA

- `public/manifest.webmanifest` — name/short_name "Atlas", `start_url: "/add"`, `scope: "/"`,
  `display: "standalone"`, `orientation: "portrait"`, background & theme `#0b0e14`, icons
  192 / 512 / 512-maskable.
- `public/sw.js` — deliberately conservative, `const CACHE = "ft-v3"`:
  - `install` precaches `/offline.html`, `/icons/icon-192.png`, `/manifest.webmanifest`, then `skipWaiting()`.
  - `activate` deletes every cache except the current one, then `clients.claim()`.
  - `fetch`: ignore non-GET and cross-origin. `/_next/static` and `/icons` → **cache-first, but
    only ever store a response when `res.ok`** (a transient 404/500 must never poison the cache).
    Navigations → **network-first**, falling back to `/offline.html` only when `fetch` rejects
    (a 5xx passes through so the app's error boundary can offer a retry). Everything else:
    untouched, straight to the network.
  - Bump `CACHE` whenever the file changes.
- `public/offline.html` — a standalone styled offline shell matching the dark theme.
- `scripts/gen-icons.mjs` — generates the icon set from a source `public/brand-icon.png`.

---

## 13. Docker self-hosting

`Dockerfile` — multi-stage on `node:22-alpine`:
- `base` (+ `libc6-compat`) → `deps` (`npm ci`, cached on the lockfile) → `builder`
  (`DOCKER_BUILD=1`, `npm run build` → standalone).
- A separate **`tools`** stage containing only `node_modules`, `package.json`, `scripts/`, and
  `supabase/` — so `pg` and the SQL never enter the runtime image.
- `runner`: copy `public`, `.next/standalone`, `.next/static`; create a non-root `nextjs:nodejs`
  user; `PORT=3000`, `HOSTNAME=0.0.0.0`; `CMD ["node", "server.js"]`.

`docker-compose.yml` — an `app` service (env_file `.env.local`, healthcheck hitting `/login`) plus
`migrate` and `seed` one-offs behind `profiles: ["setup"]` targeting the `tools` stage.

Document in the README that **HTTPS is required** in production (the session cookie is `Secure`),
so a TLS reverse proxy must sit in front.

---

## 14. Non-obvious rules — violating these causes real bugs

1. **Never `backdrop-filter` on a sticky element.** It silently stops sticking in Chromium.
   This broke the app header on every page once already.
2. **`body { min-height: 100% }`, never `height`.** A fixed-height flex body caps its children and
   kills sticky positioning past one screen.
3. **Paginate every full-table read** — PostgREST caps at 1000 rows.
4. **Tolerate error code `42P01`** ("table does not exist") on newer tables so the app still boots
   against a partially migrated DB.
5. **Coerce Postgres `numeric` to `Number`** on read (forex/bond units) — the client returns strings.
6. **Resolve recurring rules by ordering `effective_from` ascending** so the last Map write wins.
7. **`todayISO()` must offset-correct** before `toISOString()`, or the date flips near midnight in
   non-UTC timezones. `DaySwitcher` does all arithmetic in `Date.UTC`.
8. **Restore-then-persist** for `sessionStorage`/`localStorage` state, gated on a `hydrated` flag —
   StrictMode's double-invoked effects will otherwise overwrite saved values with defaults.
9. **Privacy masking must not resize anything**: transparent real text + absolutely positioned
   `::after` dots. A fixed 4-dot run also hides the *length* of the amount.
10. **`getSavingsBuckets` uses active categories only**, so an archived legacy bucket can't
    double-count against a module that tracks the same money.
11. **Stock P/L excludes unpriced tickers** from both value and cost, so the percentage is never
    computed against a partial denominator.
12. **Editing a paylater item does not rewrite already-booked months** — paid months keep their
    original expense as historical record.
13. Delete of an archived category is safe **by FK design** — verify `archived` first, then let
    `on delete set null` / `cascade` do the rest.
14. **A category name in application code is a bug.** Names live in exactly two places: the seed
    and `CATEGORY_SETTINGS` (the default used while a key is unmapped). Anywhere else
    — an action, a page, a migration — it will one day create a duplicate category against a
    database that named things differently, silently splitting history in two.
15. **The opening month is data, not a constant.** Hardcoding it means an adopted database either
    double-counts its starting balances or ignores them entirely.

---

## 15. Build order

1. Scaffold: `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `.gitignore`,
   `.example.env`, `.dockerignore`.
2. `supabase/migrations/0001_init.sql`, `supabase/seed.sql`, `scripts/migrate.mjs`. Verify
   `npm run migrate` twice in a row is clean.
3. `lib/format.ts`, `lib/types.ts`, `lib/txnForm.ts` (pure, no deps).
4. `lib/auth.ts`, `lib/supabaseServer.ts`, `proxy.ts`, `/login`.
5. `app/globals.css`, `app/layout.tsx`, `(app)/layout.tsx`, `components/BottomNav.tsx`.
6. `lib/data.ts` → `/add` (with `TxnFields`) → `/history` → `/history/[id]`.
7. `/more/wallets`, `lib/settings.ts`, `/more` index, `/more/wallets`, `/more/categories`.
8. Budgets: `recurring_budgets` resolution → `/more/budgets` → `/more/cashflow`.
9. `/dashboard` with all three tabs.
10. Paylater (providers → items → payments), Loans.
11. `lib/stocks.ts` → `/stocks` → `/stocks/targets`; `lib/bonds.ts` → `/bonds`;
    `lib/crypto.ts` → `/crypto`; `lib/forex.ts` → `/more/forex`.
12. `lib/review.ts` + `lib/reviewData.ts` → `/charts`.
13. `lib/snapshot.ts` → `/snapshot` → `/backup`.
14. PWA (manifest, `sw.js`, `offline.html`, icons), then Dockerfile + compose, then README.

---

## 16. Acceptance checklist

- [ ] `npm run migrate` is idempotent — running it 3× leaves data untouched.
- [ ] Wrong password → error; correct password → `/add`; visiting `/login` while authed → `/add`;
      any protected route while anonymous → `/login`.
- [ ] All six transaction types save with correct wallet/category nulling, and appear in History.
- [ ] Editing a transaction's **date across a month boundary** keeps every wallet balance correct
      (the delta trigger reverses OLD and applies NEW).
- [ ] Deleting a transaction restores the previous net worth exactly.
- [ ] Net worth = opening + all subsequent moves (incl. Adjustments).
- [ ] `saving` reduces net worth and increases the saving bucket (Home Saving tab); `withdrawal` reverses both.
- [ ] A budget saved with scope `forward` applies to that month and every later month; a `month`
      override wins for exactly one month; `all` wipes both and applies everywhere.
- [ ] Daily/weekly/yearly budgets show correct monthly-equivalent totals on the dashboard.
- [ ] Paying an installment books an expense under the provider's category and marks the month;
      un-paying deletes exactly that expense.
- [ ] Collecting a loan (full and partial) books `Loan Repayment` income; un-collecting removes it.
- [ ] Buying a stock creates one `investment`; selling at a gain creates a `withdrawal` (cost basis)
      **plus** a `Trading Profit` income row; selling at a loss creates a `Realized Loss` expense
      row instead.
- [ ] Deleting a stock trade removes both linked ledger rows.
- [ ] A crypto buy/sell books the same rows as a stock one, with fractional units; selling every
      coin held is not blocked by a rounding artefact, and a coin with no live price is listed
      as unpriced rather than valued at zero.
- [ ] Forex is visibly excluded from IDR net worth and shown on its own line.
- [ ] A forex sell books cost basis back plus a realized Forex Profit/Loss row; editing one via
      History fully reverts and re-books.
- [ ] Review renders with one month and with 12+ months; "Why it changed" adds up to the change.
- [ ] `/snapshot?year=` downloads a 9-sheet workbook whose Summary totals reconcile with the app.
- [ ] Privacy toggle masks amounts with **zero layout shift** and no flash on reload.
- [ ] Installs as a PWA; the app shell loads offline; the sticky header sticks on a long page.
- [ ] `npm run build` succeeds with no TypeScript errors.
- [ ] No secret ever reaches the client bundle (no `NEXT_PUBLIC_*` exists at all).
- [ ] **Every user-visible string is English.** Grep the finished tree for the Appendix A terms
      and for `id-ID` — the only permitted hits are inside Appendix A itself and the `LOCALE`
      constant. Compact amounts read `K`/`M`/`B`, never `rb`/`jt`.
- [ ] **No hardcoded category names.** Grep `app/` and `lib/` for every seeded category name; the
      only hits allowed are `supabase/seed.sql` and `CATEGORY_SETTINGS`. Zero hits in any action, page,
      or migration.
- [ ] With a key unmapped, its action reuses the same-named category or creates exactly one, saves
      the mapping, and books. An existing mapping is never changed.
- [ ] The opening month is read from `app_settings`, never a literal.
- [ ] **Adoption test (§18):** run the migration against a *copy* of the existing production
      database, then confirm net worth matches the old instance exactly for both today and a
      month three months back, and that the duplicate-category query returns nothing.

---

## 17. Deliverables

Working code for every route above, plus a `README.md` covering: what it is, the feature list,
one-time Supabase setup, env vars, `npm run migrate` / `npm run seed` (and what each does and when
to run it), local dev, Vercel deploy, Docker self-hosting, the data model summary, and the project
layout tree.

Write real, complete implementations — no `TODO`s, no placeholder components, no mock data.

---

## 18. Adopting an existing database (plug-and-play)

A working instance of this app already exists with live data. The rebuild must be able to point
at that same Supabase project and keep working — **no export, no import, no data migration**.
This is a hard requirement, not a nice-to-have, and it is why §8 forbids hardcoded names.

### 18.1 What makes it safe

| Risk | Mitigation |
|---|---|
| Schema drift | The migration is `if not exists` throughout — running it on a populated DB adds only what's missing and alters no data. |
| Duplicate categories | Mappings are by id and never overwritten. A missing one reuses a same-named category before creating. |
| Existing names in another language | Existing mappings keep pointing at them. Set `app_settings` rows before first use if a database has none. |
| Wrong opening month | `opening_month` is backfilled from `min(wallet_balances.month)`. |
| Stale balances | The migration truncates and rebuilds `monthly_wallet_delta` from the real transaction table at the end. |
| Seed clobbering live data | The seed is never run on an adopted DB; every statement in it is `on conflict do nothing` regardless. |

### 18.2 Procedure

```bash
cp .example.env .env.local     # point SUPABASE_* + DATABASE_URL at the EXISTING project
npm run migrate                # idempotent — adds missing tables/columns/trigger, rebuilds deltas
#  DO NOT run `npm run seed`   — it is for empty databases only
npm run dev
```

Categories automated actions need are mapped on first use; to point one at an existing,
differently named category, write its `app_settings` row first.

### 18.3 Verify before trusting it

Run these against the adopted database and compare with the old instance:

1. **Net worth matches**, to the rupiah, on the dashboard for today.
2. **A past month matches** — step back three months and compare net worth and per-wallet rows.
3. `select count(*) from monthly_wallet_delta` is non-zero, and
   `select sum(delta) from monthly_wallet_delta` plus opening balances equals current net worth.
4. **No duplicate categories**: `select kind, name, count(*) from categories group by 1,2 having count(*) > 1`
   returns nothing.
5. **Every mapping resolves**: each `cat_*` row in `app_settings` points at a category that
   exists and has the right `kind`.
6. **Exercise one auto-transaction of each family** (a stock buy, a bond coupon, a crypto buy,
   a loan collection), confirm it books under the *existing* category, then delete it and confirm the
   ledger row disappears.

### 18.4 Optional one-time cleanups

Not part of the schema migration — offer them as a separate script the user may choose to run,
because they touch data:

- Archive an obsolete income category that a `withdrawal` transaction type replaced, so it stops
  appearing in pickers while history still resolves its name.
- Retire duplicate categories created by an older build: repoint
  `transactions.category_id` to the survivor, then delete the empty one.

---

## Appendix A — Bahasa Indonesia variant (opt-in only)

**Do not apply any of this unless the user explicitly asks for Bahasa Indonesia.** English is the
default and the appendix exists so the option is a lookup rather than a rewrite.

To switch: set `LOCALE = "id-ID"` in `lib/format.ts`, then substitute the terms below in
`supabase/seed.sql` (§4.2), the auto-transaction description templates (§3.5), and the UI copy.

Existing mappings are by id, so they need no change when names are in another language.

**Category names**

| English default | Bahasa Indonesia |
|---|---|
| Loan Repayment | Hutang |
| Trading Profit | Trading |
| Realized Loss | Cut Loss |
| Dividend | Dividen |
| Bond Coupon | Kupon |
| Forex Profit / Forex Loss | *unchanged* |
| Crypto Profit / Crypto Loss | *unchanged* |
| Stock / Bonds / Forex / Crypto (buckets) | *unchanged* |
| Emergency Fund | Dana Darurat |
| Salary / Freelance | Gaji / Freelance |
| Food / Entertainment / Other | Makan / Hiburan / Lainnya |

**Transaction descriptions**

| English default | Bahasa Indonesia |
|---|---|
| `Buy {TICKER} {n} lot` | `Beli {TICKER} {n} lot` |
| `Sell {TICKER} {n} lot` | `Jual {TICKER} {n} lot` |
| `Loss {TICKER} {n} lot` | `Cut loss {TICKER} {n} lot` |
| `Dividend {TICKER}` | `Dividen {TICKER}` |
| `Buy {NAME}` / `Sell {NAME}` (bonds) | `Beli {NAME}` / `Jual {NAME}` |
| `Coupon {NAME}` | `Kupon {NAME}` |
| `Buy {n} {SYMBOL}` / `Sell {n} {SYMBOL}` (crypto) | `Beli {n} {SYMBOL}` / `Jual {n} {SYMBOL}` |
| `Loss {SYMBOL}` | `Cut loss {SYMBOL}` |
| `Profit …` | *unchanged* |

**UI labels**

| English default | Bahasa Indonesia |
|---|---|
| Withdraw | Ambil Tabungan |
| My Installment | Cicilan Paylater |
| Installment providers | Penyedia Cicilan |

**Number formatting** — with `LOCALE = "id-ID"`, `Intl` handles grouping automatically
(`Rp 7.761.691`, comma as the decimal separator). The compact suffixes are the one thing `Intl`
will not do for you: swap `K` → `rb` (*ribu*), `M` → `jt` (*juta*), `B` → `M` (*miliar*). Note
the collision — `M` means *million* in English and *miliar* (billion) in Indonesian — so the
suffix table must be swapped as a unit, never term by term.
