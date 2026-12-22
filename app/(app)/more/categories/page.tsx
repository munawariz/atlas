import Link from "next/link";
import {
  getCategories,
  getCategoryGroups,
  getGroupMembers,
  getPaylaterProviders,
} from "@/lib/data";
import { CATEGORY_SETTINGS, getSettings } from "@/lib/settings";
import { automaticCategoryIds } from "@/lib/automaticCategories";
import { ChevronDown, ChevronLeft } from "@/components/icons";
import { AddGroupForm } from "./AddForms";
import CategoryTabs from "./CategoryTabs";
import GroupList from "./GroupList";

export const dynamic = "force-dynamic";

export const metadata = { title: "Categories · Atlas" };

export default async function CategoriesPage() {
  const [categories, groups, members, providers, settings] = await Promise.all([
    getCategories(true),
    getCategoryGroups(true),
    getGroupMembers(),
    getPaylaterProviders(true),
    getSettings(),
  ]);

  const automatic = automaticCategoryIds(categories, [
    ...providers.map((p) => p.category_id),
    ...CATEGORY_SETTINGS.map((s) => settings[s.key]),
  ]);

  return (
    <div className="space-y-5">
      <header className="flex items-center gap-1">
        <Link
          href="/more"
          aria-label="Back to more"
          className="-ml-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-forest-800 no-underline"
        >
          <ChevronLeft size={20} />
        </Link>
        <h1 className="font-display text-[24px] font-extrabold tracking-[-0.03em] text-ink-900">
          Categories
        </h1>
      </header>

      <CategoryTabs categories={categories} automaticIds={[...automatic]} />

      {/* Groups: what adding a transaction leads with. A group can mix kinds. */}
      <details className="group">
        <summary className="flex min-h-12 items-center gap-3 rounded-[var(--radius-card)] bg-white px-4 shadow-[var(--shadow-xs)]">
          <span className="flex-1 text-[15px] font-semibold text-ink-900">
            Groups ({groups.length})
          </span>
          <span className="chevron shrink-0 text-ink-300">
            <ChevronDown size={18} />
          </span>
        </summary>
        <div className="space-y-2 pt-2">
          <p className="text-[13px] text-ink-500">
            Shown first when you add a transaction.
          </p>
          <AddGroupForm />
          <GroupList
            groups={groups}
            categories={categories.filter((c) => !c.archived)}
            members={members}
          />
        </div>
      </details>
    </div>
  );
}
