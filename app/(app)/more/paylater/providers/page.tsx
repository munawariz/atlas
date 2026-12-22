import Link from "next/link";
import { ChevronLeft } from "@/components/icons";
import { getPaylaterProviders } from "@/lib/data";
import ProviderManager from "./ProviderManager";

export const dynamic = "force-dynamic";

export const metadata = { title: "Providers · Atlas" };

export default async function ProvidersPage() {
  const providers = await getPaylaterProviders(true);

  return (
    <div className="space-y-4">
      <header className="flex items-center gap-1">
        <Link
          href="/more/paylater"
          aria-label="Back to installments"
          className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-forest-800 no-underline"
        >
          <ChevronLeft size={20} />
        </Link>
        <h1 className="font-display text-[24px] font-extrabold tracking-[-0.03em] text-ink-900">
          Providers
        </h1>
      </header>

      <p className="text-[14px] text-ink-500">
        Each provider owns one expense category of the same name, so installment spend stays
        separate from ordinary spend. Renaming a provider renames its category too.
      </p>

      <ProviderManager providers={providers} />
    </div>
  );
}
