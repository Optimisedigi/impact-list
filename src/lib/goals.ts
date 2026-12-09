export const GOAL_TIMEFRAMES = ["90_day", "180_day", "next_phase"] as const;
export type GoalTimeframe = (typeof GOAL_TIMEFRAMES)[number];

export const GOAL_TIMEFRAME_LABELS: Record<GoalTimeframe, string> = {
  "90_day": "90-Day",
  "180_day": "180-Day",
  next_phase: "Next phase",
};

export function isGoalTimeframe(value: unknown): value is GoalTimeframe {
  return typeof value === "string" && (GOAL_TIMEFRAMES as readonly string[]).includes(value);
}
