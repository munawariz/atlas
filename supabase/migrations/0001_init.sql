-- Atlas — schema migration.
--
-- This file is IDEMPOTENT and safe to re-run forever. It never touches user data.
-- Running it against a populated database adds only what is missing (see ATLAS.md §18).
--
-- Money is integer rupiah everywhere: bigint, never numeric, never float, never cents.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type category_kind as enum ('income', 'expense', 'saving', 'investment');
exception when duplicate_object then null; end $$;

do $$ begin
  create type txn_type as enum ('expense', 'income', 'saving', 'investment', 'transfer', 'withdrawal');
exception when duplicate_object then null; end $$;

-- Adopted databases from an older build may predate `withdrawal`.
alter type txn_type add value if not exists 'withdrawal';

-- ---------------------------------------------------------------------------
-- Wallets & categories
-- ---------------------------------------------------------------------------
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
-- Weeks run Monday->Sunday.
alter table categories add column if not exists period text not null default 'monthly';
-- Marks an expense category as an installment category (one per paylater provider), so the
-- stats page can separate installment spend from normal spend.
alter table categories add column if not exists is_installment boolean not null default false;
-- Favorites float to their own tab in the Add sheet's category picker.
alter table categories add column if not exists is_favorite boolean not null default false;

-- Groups: user-named collections of categories that drive the Add sheet. A group can mix
-- kinds (e.g. "Daily Life" holding an expense, an income and a saving category), and a
-- category can belong to any number of groups.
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

-- ---------------------------------------------------------------------------
-- The single ledger
-- ---------------------------------------------------------------------------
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

-- Normalize descriptions: the app trims on entry, so bring older rows (spreadsheet-era
-- imports) in line. Whitespace-only descriptions become null. A deliberate, lossless
-- exception to the "never touch user data" rule — idempotent, whitespace only.
update transactions
  set description = nullif(btrim(description), '')
  where description is not null
    and (description <> btrim(description) or btrim(description) = '');

-- Opening balances, all stored at the single month given by app_settings.opening_month.
create table if not exists wallet_balances (
  id bigint generated always as identity primary key,
  month date not null,
  wallet_id bigint not null references wallets(id) on delete cascade,
  balance bigint not null default 0,
  unique (month, wallet_id)
);

-- ---------------------------------------------------------------------------
-- Budgets: per-month OVERRIDE beats recurring RULE (ATLAS.md §3.4)
-- ---------------------------------------------------------------------------
create table if not exists budgets (
  id bigint generated always as identity primary key,
  category_id bigint not null references categories(id) on delete cascade,
  month date not null,
  amount bigint not null default 0,
  unique (category_id, month)
);

create table if not exists recurring_budgets (
  id bigint generated always as identity primary key,
  category_id bigint not null references categories(id) on delete cascade,
  amount bigint not null default 0,
  effective_from date not null,
  unique (category_id, effective_from)
);

-- ---------------------------------------------------------------------------
-- Settings. The ONLY place category/wallet choices for automated transactions live,
-- plus `opening_month`. Nothing in the app hardcodes a category name.
-- ---------------------------------------------------------------------------
create table if not exists app_settings (key text primary key, value text);

-- opening_month: the single month `wallet_balances` stores starting balances at.
-- Adopt an existing database's month if one is already in use; otherwise leave it for the app
-- to set on first save. Never overwrite an existing value.
insert into app_settings (key, value)
select 'opening_month', to_char(min(month), 'YYYY-MM-DD') from wallet_balances
having min(month) is not null
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Installments
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Recurring entries: templates that turn into draft transactions when due. The transaction
-- type is the category's kind. `next_due` is the oldest occurrence not yet saved or skipped;
-- `due_day` remembers the intended day of the month, which a short month clamps.
-- ---------------------------------------------------------------------------
create table if not exists recurring_entries (
  id bigint generated always as identity primary key,
  category_id bigint references categories(id) on delete set null,
  wallet_id bigint references wallets(id) on delete set null,
  amount bigint not null check (amount > 0),
  description text,
  period text not null check (period in ('weekly', 'monthly')),
  next_due date not null,
  due_day int not null check (due_day between 1 and 31)
);

-- Saves drafts and moves their recurring entries on, all or nothing. An entry advances only if
-- it still sits on the date being saved, so a second tap or device cannot book it twice.
create or replace function fn_save_drafts(p_rows jsonb, p_due jsonb)
returns void language plpgsql as $$
declare d record;
begin
  for d in
    select * from jsonb_to_recordset(p_due) as x(id bigint, due date, next_due date) order by id
  loop
    update recurring_entries set next_due = d.next_due
      where id = d.id and next_due = d.due;
    if not found then
      raise exception 'recurring entry % is no longer due on %', d.id, d.due using errcode = 'AT001';
    end if;
  end loop;

  insert into transactions
    (occurred_on, type, amount, description, category_id, source_wallet_id, dest_wallet_id)
  select occurred_on, type, amount, description, category_id, source_wallet_id, dest_wallet_id
  from jsonb_to_recordset(p_rows) as r(
    occurred_on date, type txn_type, amount bigint, description text,
    category_id bigint, source_wallet_id bigint, dest_wallet_id bigint);
end;
$$;

-- ---------------------------------------------------------------------------
-- Forex. `units` is the CURRENT balance; NOT counted in IDR net worth.
-- ---------------------------------------------------------------------------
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
create index if not exists idx_forex_txn_account on forex_transactions (account_id);

-- ---------------------------------------------------------------------------
-- Loans = money OTHER PEOPLE owe the user (receivables), collected month by month or in
-- one payment.
-- ---------------------------------------------------------------------------
create table if not exists loans (
  id bigint generated always as identity primary key,
  person text not null,
  note text,
  installment bigint not null default 0,
  lender text
);

-- A one-payment loan has no monthly rhythm to schedule from, so it carries an optional
-- deadline instead of a start month. Null means no date was agreed.
alter table loans add column if not exists deadline date;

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

-- ---------------------------------------------------------------------------
-- Stocks. Quantity is in lots; 1 lot = 100 shares (IDX market convention).
-- ---------------------------------------------------------------------------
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

-- Bonds: buy/sell move principal in/out of the bond bucket; coupons are income.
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

-- Crypto. Quantity is in COINS and is fractional, so `units` is numeric — unlike stocks,
-- which trade in whole lots. Cost basis is average cost per coin, and a sell books its
-- realized P/L exactly the way a stock sale does.
create table if not exists crypto_trades (
  id bigint generated always as identity primary key,
  symbol text not null,            -- coin symbol, e.g. BTC / ETH
  side text not null check (side in ('buy', 'sell')),
  units numeric not null check (units > 0),
  idr bigint not null,             -- money spent (buy) / received (sell)
  occurred_on date not null,
  opening boolean not null default false,  -- pre-existing holding, books no money movement
  wallet_id bigint references wallets(id) on delete set null,
  txn_id bigint references transactions(id) on delete set null,
  pl_txn_id bigint references transactions(id) on delete set null,
  realized_pl bigint
);
create index if not exists idx_crypto_trades_symbol on crypto_trades (symbol);

-- ETFs, held at a broker that keeps its own USD cash. Everything inside a broker is in USD;
-- the IDR ledger only sees money crossing the border — a top-up (`investment` into the ETF
-- bucket) and a withdrawal back to a wallet (cost basis out, plus a P/L row). Buys, sells and
-- dividends move USD cash and holdings only, so they book no ledger rows.
create table if not exists etf_accounts (
  id bigint generated always as identity primary key,
  name text not null unique,       -- the broker
  sort_order int not null default 0
);

create table if not exists etf_trades (
  id bigint generated always as identity primary key,
  account_id bigint not null references etf_accounts(id) on delete cascade,
  side text not null check (side in ('topup', 'withdraw', 'buy', 'sell', 'dividend')),
  ticker text,                     -- buy / sell / dividend only
  units numeric,                   -- buy / sell only; fractional shares allowed
  usd numeric not null check (usd > 0),  -- USD credited, spent, received or paid out
  idr bigint,                      -- topup / withdraw only: rupiah paid / received
  rate numeric,                    -- topup / withdraw only: IDR per USD as entered
  occurred_on date not null,
  wallet_id bigint references wallets(id) on delete set null,
  txn_id bigint references transactions(id) on delete set null,     -- topup = investment / withdraw = cost-basis withdrawal
  pl_txn_id bigint references transactions(id) on delete set null,  -- withdraw: realized IDR P/L
  realized_pl bigint               -- withdraw only, in IDR
);
create index if not exists idx_etf_trades_account on etf_trades (account_id);
-- Optional conversion fee and tax on a top-up or withdrawal, in rupiah. Each is its own
-- `expense` from the wallet, so neither touches the ETF bucket or the USD side.
alter table etf_trades add column if not exists fee bigint;
alter table etf_trades add column if not exists tax bigint;
alter table etf_trades add column if not exists fee_txn_id bigint references transactions(id) on delete set null;
alter table etf_trades add column if not exists tax_txn_id bigint references transactions(id) on delete set null;

-- Credit cards. A card IS a wallet: its balance runs negative as you spend, so a purchase is an
-- ordinary `expense` booked the day you swipe and net worth falls by what you owe. Paying the
-- bill is a `transfer` from a cash wallet into the card; interest and fees are `expense`s
-- charged to the card. This table holds only what a wallet does not — the card's terms — and
-- every bill, minimum and status is derived from the card wallet's ledger rows.
create table if not exists credit_cards (
  id bigint generated always as identity primary key,
  wallet_id bigint not null unique references wallets(id) on delete cascade,
  credit_limit bigint not null default 0,
  statement_day int not null default 1 check (statement_day between 1 and 31),
  due_day int not null default 15 check (due_day between 1 and 31),
  interest_rate numeric not null default 1.75,  -- percent per month
  min_pct numeric not null default 5,           -- minimum payment, percent of the bill
  min_floor bigint not null default 50000,      -- smallest minimum; a smaller bill is due in full
  -- Installments billed on this card. Read-only here: they are still paid on My Installment.
  provider_id bigint references paylater_providers(id) on delete set null
);
-- Issuer-specific terms (Honest, for one): a monthly admin fee as a percent of the principal on
-- each statement, refunded when that bill is paid in full on time; a minimum that is at least
-- the statement's interest and fees; and whether a missed minimum carries a late fee at all.
alter table credit_cards add column if not exists admin_fee_pct numeric not null default 0;
alter table credit_cards add column if not exists min_covers_charges boolean not null default false;
alter table credit_cards add column if not exists late_fee boolean not null default true;

-- ---------------------------------------------------------------------------
-- Materialized monthly deltas + trigger (ATLAS.md §4.1) — performance-critical.
-- balance at end of month M = opening + sum(delta) where month <= M
-- ---------------------------------------------------------------------------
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

-- sgn = +1 to apply, -1 to reverse. Mirrors the balance rule in ATLAS.md §3.3 EXACTLY.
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

-- Rebuild from scratch at the end of the migration (idempotent). This is what makes an
-- adopted database's balances correct on the first run.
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
