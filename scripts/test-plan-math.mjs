import assert from "node:assert/strict";
import { adjustAmount, monthlyOf, planTotals } from "../lib/planMath.ts";

// Cadence conversions match lib/data monthlyEquivalent.
assert.equal(monthlyOf(10_000, "daily"), 304_000);
assert.equal(monthlyOf(100_000, "weekly"), 434_500);
assert.equal(monthlyOf(1_200_000, "yearly"), 100_000);
assert.equal(monthlyOf(500_000, "monthly"), 500_000);

// income 12m, auto net 3.1m, budgets 8.8m (expense 6.3m + saving 1m + investment 1.5m).
const lines = [
  { kind: "income", monthly: 12_000_000 },
  { kind: "expense", monthly: 6_300_000 },
  { kind: "saving", monthly: 1_000_000 },
  { kind: "expense", monthly: 0 }, // unset rows count for nothing
];
const t = planTotals(lines, 3_100_000, 1_500_000);
assert.deepEqual(t, { income: 12_000_000, auto: 3_100_000, budgets: 8_800_000, net: 100_000 });

// Negative net, and an auto net below zero (loan collection above installments) raises the net.
assert.equal(planTotals([{ kind: "expense", monthly: 1_000 }], 0, 0).net, -1_000);
assert.equal(planTotals([], -500, 0).net, 500);

// Editing one row moves the budgets and the net by exactly that delta.
const edited = planTotals(
  lines.map((l, i) => (i === 1 ? { ...l, monthly: 5_800_000 } : l)),
  3_100_000,
  1_500_000
);
assert.equal(edited.budgets, 8_300_000);
assert.equal(edited.net, 600_000);

// Chips.
assert.equal(adjustAmount(500_000, { kind: "add", by: -100_000 }), 400_000);
assert.equal(adjustAmount(50_000, { kind: "add", by: -100_000 }), 0);
assert.equal(adjustAmount(500_000, { kind: "scale", by: 0.9 }), 450_000);
assert.equal(adjustAmount(333_000, { kind: "scale", by: 0.75 }), 250_000);
assert.equal(adjustAmount(0, { kind: "add", by: 100_000 }), 100_000);

console.log("plan math: ok");
