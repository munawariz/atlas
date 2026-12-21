import { redirect } from "next/navigation";

/**
 * The standalone Savings page was folded into Home's Saving tab. Kept as a redirect so old links
 * and bookmarks land on the right tab instead of a 404.
 */
export default function SavingsRedirect(): never {
  redirect("/dashboard?tab=saving");
}
