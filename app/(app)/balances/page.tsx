import { redirect } from "next/navigation";

/**
 * Starting balances no longer have a page of their own: a wallet's balance is fixed from the
 * Wallets page ("Match real balance"), which books a visible adjustment instead of rewriting
 * the opening figure. Old links and bookmarks land there.
 */
export default function BalancesRedirect(): never {
  redirect("/more/wallets");
}
