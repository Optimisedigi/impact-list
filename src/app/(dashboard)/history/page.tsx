import { getFocusHistory, type FocusHistoryPage } from "@/server/actions/focus-history";
import { getAllCategories } from "@/server/actions/categories";
import { buildCategoryMap } from "@/lib/constants";
import { FOCUS_KINDS, type FocusKind } from "@/lib/focus-history";
import { HistoryTimeline } from "./components/history-timeline";

const PAGE_SIZE = 50;

async function loadFocusHistory(kind: string | null, before: string | null): Promise<FocusHistoryPage> {
  "use server";
  const safeKind = FOCUS_KINDS.includes(kind as FocusKind) ? (kind as FocusKind) : undefined;
  const safeBefore = typeof before === "string" && before.length <= 64 ? before : undefined;
  return getFocusHistory({ kind: safeKind, before: safeBefore, limit: PAGE_SIZE });
}

export default async function HistoryPage() {
  const [initial, dbCategories] = await Promise.all([
    getFocusHistory({ limit: PAGE_SIZE }),
    getAllCategories(),
  ]);
  const categoryLabels = Object.fromEntries(
    Object.entries(buildCategoryMap(dbCategories)).map(([key, { label }]) => [key, label])
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Focus history</h1>
        <p className="text-sm text-muted-foreground">
          Every change to your goals, weekly priorities, business context and category targets, newest first.
        </p>
      </div>
      <HistoryTimeline initial={initial} categoryLabels={categoryLabels} load={loadFocusHistory} />
    </div>
  );
}
