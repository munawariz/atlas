// Run with `npm test` (Node 22.18+, which strips the types from lib/recurring.ts itself).
import assert from "node:assert/strict";
import { dueEntries, nextDueDate } from "../lib/recurring.ts";

// Monthly: plain, year end, and the 31st through February and back.
assert.equal(nextDueDate("2026-12-25", "monthly", 25), "2027-01-25");
assert.equal(nextDueDate("2027-01-31", "monthly", 31), "2027-02-28");
assert.equal(nextDueDate("2027-02-28", "monthly", 31), "2027-03-31");
assert.equal(nextDueDate("2028-01-30", "monthly", 30), "2028-02-29");

// Weekly crosses a month and a year.
assert.equal(nextDueDate("2026-12-28", "weekly", 28), "2027-01-04");

const entry = (id, next_due, category_id = 1, wallet_id = 1) => ({
  id, next_due, category_id, wallet_id, amount: 1000, description: null, period: "monthly", due_day: 1,
});
const due = dueEntries(
  [
    entry(1, "2026-12-20"),
    entry(2, "2026-12-01"),
    entry(3, "2026-12-21"), // not yet
    entry(4, "2026-12-01", 2), // archived category
    entry(5, "2026-12-01", 1, 2), // archived wallet
    entry(6, "2026-12-01", null), // deleted category
  ],
  [{ id: 1, archived: false }, { id: 2, archived: true }],
  [{ id: 1, archived: false }, { id: 2, archived: true }],
  "2026-12-20"
);
assert.deepEqual(due.map((e) => e.id), [2, 1]);

console.log("recurring: ok");
