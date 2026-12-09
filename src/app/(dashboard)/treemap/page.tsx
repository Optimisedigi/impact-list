import { getAllTasks } from "@/server/queries/tasks";
import { LeverageTreemap } from "./components/leverage-treemap";
import { PageHeader } from "@/components/layout/page-header";

export default async function TreemapPage() {
  const tasks = await getAllTasks();
  const scored = tasks.filter((t) => t.status !== "done" && (t.leverageScore ?? 0) > 0).length;

  return (
    <div className="flex h-[calc(100vh-3rem)] flex-col">
      <PageHeader
        className="shrink-0 mb-4"
        title="Leverage treemap"
        description={`${scored} scored open task${scored === 1 ? "" : "s"}. Bigger area means more leverage toward your 90-day goal.`}
      />
      <div className="flex-1 min-h-0">
        <LeverageTreemap tasks={tasks} />
      </div>
    </div>
  );
}
