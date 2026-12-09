import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { GrowthPhase } from "@/types";

function NextPhase({ phase }: { phase: GrowthPhase | null }) {
  return (
    <section aria-label="Next phase" className="mx-4 mt-1 border-t border-border pt-2 pb-1">
      <p className="text-xs font-medium text-muted-foreground">Next phase</p>
      {phase ? (
        <>
          <p className="font-medium break-words">{phase.name}</p>
          {phase.description && (
            <p className="text-sm text-muted-foreground line-clamp-3 whitespace-pre-line break-words">{phase.description}</p>
          )}
          {phase.focusAreas && (
            <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2 break-words">Focus: {phase.focusAreas}</p>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          No next phase yet.{" "}
          <Link href="/settings" className="text-primary underline-offset-2 hover:underline">
            Add it in Settings
          </Link>
        </p>
      )}
    </section>
  );
}

type ScoredTask = { status: string; leverageScore: number | null };

export function PhaseProgressRing({
  phase,
  nextPhase = null,
  tasks,
}: {
  phase: GrowthPhase | null;
  nextPhase?: GrowthPhase | null;
  tasks: ScoredTask[];
}) {
  if (!phase) {
    return (
      <Card className="glass py-2 gap-1">
        <CardContent className="flex h-24 items-center justify-center">
          <p className="text-sm text-muted-foreground">No active 90-day goal set.</p>
        </CardContent>
        <NextPhase phase={nextPhase} />
      </Card>
    );
  }

  // Count tasks with high leverage (>=7) as goal-aligned, since they directly drive the 90-day goal
  const goalTasks = tasks.filter(
    (t) => t.status !== "done" && (t.leverageScore ?? 0) >= 7
  );
  const allScoredTasks = tasks.filter(
    (t) => t.leverageScore != null
  );
  const doneScoredTasks = allScoredTasks.filter((t) => t.status === "done");
  const doneGoalTasks = tasks.filter(
    (t) => t.status === "done" && (t.leverageScore ?? 0) >= 7
  );
  const totalGoal = goalTasks.length + doneGoalTasks.length;
  const done = doneGoalTasks.length;
  const pct = totalGoal > 0 ? (done / totalGoal) * 100 : 0;

  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <Card className="glass py-2 gap-1">
      <CardHeader className="px-4 py-0">
        <CardTitle className="text-base">90-Day Goal Progress</CardTitle>
      </CardHeader>
      <CardContent className="flex items-center gap-3 px-4 pb-1 pt-0">
        <svg width="80" height="80" viewBox="0 0 100 100" className="shrink-0">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="6"
            className="text-muted"
          />
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="6"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            transform="rotate(-90 50 50)"
            className="transition-all duration-500"
          />
          <text x="50" y="50" textAnchor="middle" dominantBaseline="central" className="fill-foreground text-sm font-bold" fontSize="16">
            {Math.round(pct)}%
          </text>
        </svg>
        <div className="min-w-0 flex-1">
          <p className="font-medium break-words">{phase.name}</p>
          <p className="text-sm text-muted-foreground">
            {done}/{totalGoal} high-leverage tasks done
          </p>
          {phase.focusAreas && (
            <p className="mt-0.5 text-xs text-muted-foreground line-clamp-3 break-words">{phase.focusAreas}</p>
          )}
        </div>
      </CardContent>
      <NextPhase phase={nextPhase} />
    </Card>
  );
}
