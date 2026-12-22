import assert from "node:assert/strict";
import { automaticCategoryIds } from "../lib/automaticCategories.ts";

const cat = (id, kind, name, is_installment = false) => ({ id, kind, name, is_installment });
const list = [
  cat(1, "expense", "Food"),
  cat(2, "expense", "Provider", true),
  cat(3, "income", "Hutang"),
  cat(4, "expense", "lending"),
  cat(5, "income", "Lending"),
];
assert.deepEqual([...automaticCategoryIds(list, ["3", undefined, null, ""])], [2, 3, 4]);
console.log("automatic: ok");
