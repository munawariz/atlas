import assert from "node:assert/strict";
import { loanTotals, loanMeta, timeAgo } from "../lib/loans.ts";

const slot = (amount, paid = false) => ({ amount, paid });

// Partial, then nothing: left counts each month.
assert.deepEqual(loanTotals(100, [slot(40), slot(null)]), {
  expected: 200, collected: 40, left: 160, monthsLeft: 2, finished: false,
});
// A round-up on one month does not reduce the next.
assert.equal(loanTotals(100, [slot(150, true), slot(null)]).left, 100);
// One-off loan rounded up: left floors at 0.
assert.equal(loanTotals(100, [slot(120, true)]).left, 0);
assert.equal(loanTotals(100, [slot(120, true)]).finished, true);
// Legacy paid month without an amount counts in full.
assert.equal(loanTotals(100, [slot(null, true)]).finished, true);
assert.equal(loanTotals(100, []).finished, false);

assert.equal(loanMeta({}, 1), null);
assert.equal(loanMeta({ loan_meta_1: "junk" }, 1), null);
assert.equal(loanMeta({ loan_meta_1: '{"source":"wallet","plan":false}' }, 1).plan, false);

assert.equal(timeAgo("2026-12-22", "2026-12-22"), "today");
assert.equal(timeAgo("2026-12-21", "2026-12-22"), "yesterday");
assert.equal(timeAgo("2026-12-10", "2026-12-22"), "12 days ago");
assert.equal(timeAgo("2026-10-01", "2026-12-22"), "2 months ago");
assert.equal(timeAgo("2024-12-01", "2026-12-22"), "2 years ago");

console.log("loans: ok");
