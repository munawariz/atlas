import { redirect } from "next/navigation";

/** Providers live under Installments now; this keeps old links and bookmarks working. */
export default function ProvidersRedirect() {
  redirect("/more/paylater");
}
