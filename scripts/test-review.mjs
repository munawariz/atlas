import assert from "node:assert/strict";
import { buildReview, clampRange, semesterOf, worthAt, lentItems } from "../lib/review.ts";

const txn = (id, occurred_on, type, amount, extra = {}) => ({
  id, occurred_on, type, amount, description: null, category_id: null,
  source_wallet_id: null, dest_wallet_id: null, ...extra,
});
const cat = (id, name, kind, extra = {}) => ({
  id, name, kind, archived: false, period: "monthly", is_installment: false, ...extra,
});

const input = {
  today: "2026-08-10",
  openingMonth: "2025-12-01",
  opening: [{ wallet_id: 1, balance: 10_000 }, { wallet_id: 2, balance: 0 }],
  cardWalletIds: [2],
  categories: [
    cat(1, "Food", "expense"), cat(2, "Fun", "expense"), cat(3, "Paylater", "expense"),
    cat(4, "Lending", "expense"), cat(5, "Cut Loss", "expense"), cat(6, "Salary", "income"),
    cat(7, "Collected", "income"), cat(8, "Fund", "saving"),
  ],
  providers: [{ id: 1, name: "Acme Paylater", category_id: 3 }, { id: 2, name: "Sam card", category_id: 3 }],
  txns: [
    // Previous semester: one inside the first 41 days, one after them.
    txn(1, "2026-01-15", "expense", 100, { category_id: 1, source_wallet_id: 1 }),
    txn(2, "2026-05-15", "expense", 900, { category_id: 1, source_wallet_id: 1 }),
    txn(3, "2026-07-02", "income", 5_000, { category_id: 6, dest_wallet_id: 1 }),
    txn(4, "2026-07-03", "expense", 400, { category_id: 1, source_wallet_id: 1 }),
    txn(5, "2026-07-04", "expense", 50, { category_id: 2, source_wallet_id: 2 }),
    txn(6, "2026-07-05", "expense", 200, { category_id: 3, source_wallet_id: 1 }),
    txn(7, "2026-07-06", "expense", 30, { category_id: 5, source_wallet_id: 1 }),
    txn(8, "2026-08-01", "expense", 300, { category_id: 4, source_wallet_id: 1 }),
    txn(9, "2026-08-02", "income", 100, { category_id: 7, dest_wallet_id: 1 }),
    txn(10, "2026-08-03", "saving", 500, { category_id: 8, source_wallet_id: 1 }),
  ],
  items: [
    { id: 1, monthly_amount: 200, first_month_date: "2026-07-01", last_month_date: "2026-09-01", provider_id: 1 },
    // Money passed on: a loan from the same person covers it.
    { id: 2, monthly_amount: 70, first_month_date: "2026-08-01", last_month_date: "2026-09-01", provider_id: 2 },
  ],
  itemPayments: [{ item_id: 1, month: "2026-07-01", expense_txn_id: 6 }],
  loans: [{ id: 1, person: "Sam", installment: 70, lender: "Other Bank" }],
  loanPayments: [
    { id: 1, loan_id: 1, period_month: "2026-08-01", paid: false, amount: null },
    { id: 2, loan_id: 1, period_month: "2026-09-01", paid: false, amount: null },
  ],
  collections: [],
  lentItemIds: [],
  forexTxnIds: [],
  unlinkedForexBuys: [],
  moduleCategoryIds: [],
  collectionCategoryId: 7,
  lossCategoryIds: [5],
  lendingCategoryIds: [4],
  holdingsAt: () => 1_000,
  budgetRules: [{ category_id: 1, amount: 300, effective_from: "2026-07-01" }],
  budgetOverrides: [],
};

assert.deepEqual(semesterOf("2026-08-01"), { from: "2026-07-01", to: "2026-12-01" });
assert.deepEqual(clampRange("2020-01-01", "2030-01-01", "2025-12-01", "2026-08-10"), {
  from: "2026-01-01", to: "2026-12-01",
});

// Today: every installment and loan counts; past: only those whose schedule had started.
const now = worthAt(input, "2026-08-10");
assert.equal(now.installments, 400 + 140);
assert.equal(now.owedToYou, 140);
assert.equal(now.cardOwed, 50);
assert.equal(now.savings, 500);
assert.equal(now.total, now.wallets + 500 + 1_000 + 140 - 540);
const june = worthAt(input, "2026-06-30");
assert.equal(june.installments, 0);
assert.equal(june.owedToYou, 0);

assert.deepEqual([...lentItems(input)], [2]);

const r = buildReview(input, "2026-07-01", "2026-12-01");
assert.equal(r.inProgress, true);
const { earned, everyday, installments, losses, other } = r.why;
assert.equal(earned + everyday + installments + losses + other, r.end.total - r.start.total);
assert.equal(earned, 5_000); // the collected loan is not earning
assert.equal(everyday, -450); // no installment payment, loss or lending
assert.equal(installments, -600); // the lent-on item is not a purchase
assert.equal(losses, -30);
// Compared with the same number of days of the previous semester.
assert.equal(r.everyday.delta, 450 - 100);
assert.equal(r.everyday.driver, "Food");
assert.deepEqual(r.everyday.categories[0].budget, { over: 1, months: 2 });
assert.equal(r.installmentsEnd, "2026-09-01");
assert.equal(r.bars.length, 2);

// Money booked to a removed investment category is dropped once the Forex buy claims it.
const forex = {
  ...input,
  txns: [txn(1, "2026-02-01", "investment", 600, { source_wallet_id: 1 })],
  unlinkedForexBuys: [{ occurred_on: "2026-03-01", idr: 600 }],
};
assert.equal(worthAt(forex, "2026-02-28").savings, 600);
assert.equal(worthAt(forex, "2026-03-31").savings, 0);

// The five biggest of the range and of each month.
const many = {
  ...input,
  txns: [1, 2, 3, 4, 5, 6, 7].map((n) =>
    txn(100 + n, n === 7 ? "2026-08-01" : "2026-07-01", "expense", n * 10, { category_id: 1, source_wallet_id: 1 })
  ),
};
const [food] = buildReview(many, "2026-07-01", "2026-12-01").everyday.categories;
assert.deepEqual(food.biggest.map((t) => t.amount), [70, 60, 50, 40, 30]);
assert.deepEqual(food.monthly[0].biggest.map((t) => t.amount), [60, 50, 40, 30, 20]);
assert.deepEqual(food.monthly[1].biggest.map((t) => t.amount), [70]);
assert.deepEqual(food.monthly[2].biggest, []);

// Nothing to compare with in the first semester of records.
assert.equal(buildReview(input, "2026-01-01", "2026-06-01").everyday.delta, null);

console.log("review: ok");
