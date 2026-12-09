import { getAllTasks } from "@/server/queries/tasks";
import { MatrixChart } from "./components/matrix-chart";
import { PageHeader } from "@/components/layout/page-header";

export default async function MatrixPage() {
  const tasks = await getAllTasks();
  const open = tasks.filter((t) => t.status !== "done");
  const scored = open.filter((t) => t.leverageScore != null).length;
  const unscored = open.length - scored;

  return (
    <div className="flex h-[calc(100vh-3rem)] flex-col">
      <PageHeader
        className="shrink-0 mb-4"
        title="Priority matrix"
        description={`${scored} scored task${scored === 1 ? "" : "s"}${unscored > 0 ? `, ${unscored} without a score hidden` : ""}`}
      />
      <div className="flex-1 min-h-0">
        <MatrixChart tasks={tasks} />
      </div>
    </div>
  );
}
