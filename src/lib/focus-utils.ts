import type { Task } from "@/types";
import { getWeekBounds, todayLocalISO } from "./time-utils";

export type FocusBoardCandidate = Pick<
  Task,
  "status" | "toComplete" | "deadline" | "dismissedFromFocus" | "starredAt"
>;

export interface WeekBounds {
  start: string;
  end: string;
}

/**
 * Client-side mirror of the Focus board membership rules in `getThisWeekTasks`
 * (src/server/queries/analytics.ts): a task is on the board when it is not done
 * or dismissed and either starred, marked today/this_week, or due within the
 * current week. Keep in sync with that query. (Top-priority leverage-fill cards
 * are the one case the client cannot predict.)
 */
export function isOnFocusBoard(
  task: FocusBoardCandidate,
  weekBounds: WeekBounds = getWeekBounds(0)
): boolean {
  if (task.status === "done" || task.dismissedFromFocus) return false;
  if (task.starredAt) return true;
  if (task.toComplete === "today" || task.toComplete === "this_week") return true;
  if (!task.deadline) return false;
  return task.deadline >= weekBounds.start.slice(0, 10) && task.deadline <= weekBounds.end.slice(0, 10);
}

function isoDayNumber(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

/** Whole days a deadline has passed (0 when not late or no deadline). */
export function daysLate(deadline: string | null | undefined, today: string = todayLocalISO()): number {
  if (!deadline) return 0;
  return Math.max(0, isoDayNumber(today) - isoDayNumber(deadline));
}

/** "14 Nov, 25 days late", or null when the deadline hasn't passed. */
export function lateLabel(deadline: string | null | undefined, today: string = todayLocalISO()): string | null {
  const days = daysLate(deadline, today);
  if (!deadline || days === 0) return null;
  const [y, m, d] = deadline.slice(0, 10).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return `${date}, ${days} day${days === 1 ? "" : "s"} late`;
}
