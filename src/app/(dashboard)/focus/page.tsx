import {
  getTimeAllocationByPeriod,
  getTopTasksByLeverage,
  getOverdueTasks,
  getThisWeekTasks,
  getDismissedFocusTasks,
} from "@/server/queries/analytics";
import { getWeeklyHoursHistory } from "@/server/queries/daily-logs";
import { getBusinessContext } from "@/server/actions/business-context";
import { RecentWeeksHoursChart } from "@/app/(dashboard)/analytics/components/hours-charts";
import { getActiveGoals } from "@/server/queries/growth-phases";
import { generateRecurringTasks } from "@/server/actions/recurring-tasks";
import { getScoredTaskSummaries } from "@/server/queries/tasks";
import { db } from "@/db";
import { categoryTargets } from "@/db/schema";
import { TopTasks } from "./components/top-tasks";
import { TimeAllocationTracker } from "./components/time-allocation-tracker";
import { WeekQueue } from "./components/week-queue";
import { RemovedFromFocus } from "./components/removed-from-focus";
import { PhaseProgressRing } from "./components/phase-progress-ring";
import { FocusDndProvider } from "./components/focus-dnd-provider";
import type { PeriodKey } from "@/server/queries/analytics";
import { ScoreButton } from "@/components/ui/score-button";
import { buildFocusOrder } from "@/lib/focus-rank";
import { PageHeader } from "@/components/layout/page-header";

async function fetchAllocation(period: PeriodKey) {
  "use server";
  return getTimeAllocationByPeriod(period);
}

export default async function FocusPage() {
  const [topTasks, overdueTasks, weekTasks, allocation, { goal90, goalNext }, scoredTasks, targets, removedTasks, weeklyHours] =
    await Promise.all([
      getTopTasksByLeverage(3),
      getOverdueTasks(),
      getThisWeekTasks(),
      getTimeAllocationByPeriod("this_month"),
      getActiveGoals(),
      getScoredTaskSummaries(),
      db.select().from(categoryTargets),
      getDismissedFocusTasks(),
      getBusinessContext().then((ctx) => getWeeklyHoursHistory(ctx?.startDate || null, 12)),
      generateRecurringTasks({ skipRevalidate: true }),
    ]);

  const overdueIds = new Set(overdueTasks.map((t) => t.id));
  const topIds = new Set(topTasks.map((t) => t.id));
  const topAndWeekIds = new Set([...topTasks.map((t) => t.id), ...weekTasks.map((t) => t.id)]);
  // Dismissed tasks live in the "Removed from focus" section (with their restore
  // star) instead of the Overdue strip.
  const standaloneOverdue = overdueTasks.filter((t) => !topAndWeekIds.has(t.id) && !t.dismissedFromFocus);
  const focusWeekTasks = weekTasks.filter((t) => !topIds.has(t.id));
  const filteredWeekTasks = focusWeekTasks.filter((t) => !t.unnumberedInFocus);
  const unnumberedWeekTasks = focusWeekTasks.filter((t) => t.unnumberedInFocus);
  const focusOrder = buildFocusOrder(topTasks, weekTasks);
  const queueTaskIds = focusOrder.ids.slice(focusOrder.topCount);
  const nowCount = Math.min(1, topTasks.length);
  const upNextCount = Math.max(0, topTasks.length - 1);
  const weekCount = filteredWeekTasks.length + unnumberedWeekTasks.length;
  const overdueCount = standaloneOverdue.length;

  return (
    <div className="space-y-2.5 min-w-0">
      <PageHeader
        compact
        title="Focus"
        description={
          <>
            {nowCount} now, {upNextCount} up next, {weekCount} this week
            {overdueCount > 0 && (
              <>
                , <span className="font-semibold text-destructive tabular-nums">{overdueCount} overdue</span>
              </>
            )}
          </>
        }
        actions={
          <div className="hidden md:block">
            <ScoreButton />
          </div>
        }
      />

      <FocusDndProvider>
        {/* DOM order is the phone order: Now, Up next, This week, then the side cards.
            From lg up the side cards move into a narrow right column. */}
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-3.5">
          <div className="flex min-w-0 flex-col gap-2.5">
            <TopTasks tasks={topTasks} overdueIds={overdueIds} queueTaskIds={queueTaskIds} />
            <WeekQueue tasks={filteredWeekTasks} overdueIds={overdueIds} overdueTasks={standaloneOverdue} topTaskIds={topTasks.map((t) => t.id)} topTasks={topTasks} unnumberedTasks={unnumberedWeekTasks} />
          </div>
          <aside aria-label="Goal and hours" className="flex min-w-0 flex-col gap-2.5">
            <PhaseProgressRing phase={goal90} nextPhase={goalNext} tasks={scoredTasks} />
            <TimeAllocationTracker
              initialData={allocation}
              targets={targets}
              fetchAllocation={fetchAllocation}
            />
            <RecentWeeksHoursChart data={weeklyHours} />
          </aside>
        </div>
      </FocusDndProvider>

      <RemovedFromFocus tasks={removedTasks} />
    </div>
  );
}
