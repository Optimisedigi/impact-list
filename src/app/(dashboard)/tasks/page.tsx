import { getTasksByFilter, getDistinctClients } from "@/server/queries/tasks";
import { getTopTasksByLeverage, getThisWeekTasks } from "@/server/queries/analytics";
import { buildFocusOrder } from "@/lib/focus-rank";
import { getAllClients } from "@/server/actions/clients";
import { getAllCategories } from "@/server/actions/categories";
import { generateRecurringTasks } from "@/server/actions/recurring-tasks";
import { buildCategoryMap, buildCategoryOptions } from "@/lib/constants";
import { TaskTable } from "./components/task-table";
import { TaskFilters } from "./components/task-filters";
import { TaskForm } from "./components/task-form";
import { ScoreButton } from "@/components/ui/score-button";
import { HowItWorksDialog } from "./components/how-it-works-dialog";
import { PageHeader } from "@/components/layout/page-header";

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; category?: string; client?: string; search?: string; highlight?: string; sort?: string; order?: string }>;
}) {
  const params = await searchParams;
  // Normalize order to "asc" | "desc" so the table UI doesn't need to handle garbage.
  const sortOrder = params.order === "asc" ? "asc" : "desc";
  // Auto-generate any due recurring tasks in parallel with data fetching
  const [tasks, clients, managedClients, dbCategories, , topTasks, weekTasks] = await Promise.all([
    getTasksByFilter(params),
    getDistinctClients(),
    getAllClients(),
    getAllCategories(),
    generateRecurringTasks({ skipRevalidate: true }),
    getTopTasksByLeverage(3),
    getThisWeekTasks(),
  ]);
  const focusOrder = buildFocusOrder(topTasks, weekTasks);
  const clientNames = managedClients.length > 0
    ? managedClients.map((c) => c.name)
    : clients;
  const categoryMap = buildCategoryMap(dbCategories);
  const categoryOptions = buildCategoryOptions(dbCategories);
  const openCount = tasks.filter((t) => t.status !== "done").length;
  const inProgressCount = tasks.filter((t) => t.status === "in_progress").length;
  const doneCount = tasks.length - openCount;

  return (
    <div className="flex h-[calc(100vh-3rem)] flex-col overflow-hidden">
      <PageHeader
        className="shrink-0 mb-2 sm:mb-4"
        title="Tasks"
        description={`${openCount} open, ${inProgressCount} in progress${doneCount > 0 ? `, ${doneCount} done` : ""}`}
        actions={
          <>
            <HowItWorksDialog />
            <ScoreButton />
            <TaskForm clientOptions={clientNames} categoryOptions={categoryOptions} />
          </>
        }
        filters={<TaskFilters clients={clientNames} categoryOptions={categoryOptions} initialFilters={params} />}
      />
      <div className="min-h-0 flex-1 flex flex-col">
        <TaskTable
          tasks={tasks}
          clientOptions={clientNames}
          categoryMap={categoryMap}
          categoryOptions={categoryOptions}
          highlightId={params.highlight ? Number(params.highlight) : undefined}
          currentSort={params.sort}
          currentOrder={sortOrder}
          focusOrder={focusOrder}
        />
      </div>
    </div>
  );
}
