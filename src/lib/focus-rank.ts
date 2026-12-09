import type { Task } from "@/types";
import { getWeekBounds } from "./time-utils";
import type { WeekBounds } from "./focus-utils";

export type RankRule = "today" | "leverage" | "starred" | "this_week" | "due_this_week" | "other";

export type RankCandidate = Pick<Task, "toComplete" | "deadline" | "starredAt">;

const RULE_LABELS: Record<RankRule, string> = {
  today: "You marked Today",
  leverage: "Filled by highest leverage",
  starred: "Starred",
  this_week: "Marked this week",
  due_this_week: "Due this week",
  other: "On the Focus board",
};

// Mirrors getTopTasksByLeverage (today first, then leverage fill) and
// getThisWeekTasks (starred / due this week / today or this_week) in
// src/server/queries/analytics.ts. Keep in sync with those queries.
export function rankReason(
  task: RankCandidate,
  { isTop, weekBounds = getWeekBounds(0) }: { isTop: boolean; weekBounds?: WeekBounds }
): { rule: RankRule; label: string } {
  let rule: RankRule;
  if (task.toComplete === "today") rule = "today";
  else if (isTop) rule = "leverage";
  else if (task.starredAt) rule = "starred";
  else if (task.toComplete === "this_week") rule = "this_week";
  else if (
    task.deadline &&
    task.deadline >= weekBounds.start.slice(0, 10) &&
    task.deadline <= weekBounds.end.slice(0, 10)
  )
    rule = "due_this_week";
  else rule = "other";
  return { rule, label: RULE_LABELS[rule] };
}

export interface FocusOrder {
  /** Numbered task ids in Focus order. */
  ids: number[];
  /** 1-based global Focus position per task id (top cards, then the numbered queue). */
  positions: Record<number, number>;
  topCount: number;
  /** On the board but without a number (`unnumberedInFocus`). */
  unnumberedIds: number[];
}

type OrderTask = Pick<Task, "id" | "unnumberedInFocus">;

// Same numbering as the Focus page: top cards hold 1..N, the queue continues.
export function buildFocusOrder(top: OrderTask[], week: OrderTask[]): FocusOrder {
  const topIds = new Set(top.map((t) => t.id));
  const queue = week.filter((t) => !topIds.has(t.id));
  const ids = [...top.map((t) => t.id), ...queue.filter((t) => !t.unnumberedInFocus).map((t) => t.id)];
  const positions: Record<number, number> = {};
  ids.forEach((id, i) => {
    positions[id] = i + 1;
  });
  return {
    ids,
    positions,
    topCount: top.length,
    unnumberedIds: queue.filter((t) => t.unnumberedInFocus).map((t) => t.id),
  };
}

export type FocusGroupKey = "now" | "next" | "week" | "none";

export const FOCUS_GROUP_LABELS: Record<FocusGroupKey, string> = {
  now: "Now",
  next: "Up next",
  week: "This week (Focus queue)",
  none: "Not on Focus",
};

export interface FocusGroup<T> {
  key: FocusGroupKey;
  label: string;
  tasks: T[];
}

// Focus groups in board order; "Not on Focus" keeps the incoming order. Empty groups are dropped.
export function groupTasksByFocus<T extends { id: number }>(tasks: T[], order: FocusOrder): FocusGroup<T>[] {
  const buckets: Record<FocusGroupKey, T[]> = { now: [], next: [], week: [], none: [] };
  const unnumbered = new Set(order.unnumberedIds);
  for (const task of tasks) {
    const pos = order.positions[task.id];
    if (pos === 1) buckets.now.push(task);
    else if (pos !== undefined && pos <= order.topCount) buckets.next.push(task);
    else if (pos !== undefined || unnumbered.has(task.id)) buckets.week.push(task);
    else buckets.none.push(task);
  }
  const byPos = (a: T, b: T) =>
    (order.positions[a.id] ?? Number.MAX_SAFE_INTEGER) - (order.positions[b.id] ?? Number.MAX_SAFE_INTEGER);
  buckets.next.sort(byPos);
  buckets.week.sort(byPos);
  return (Object.keys(buckets) as FocusGroupKey[])
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, label: FOCUS_GROUP_LABELS[key], tasks: buckets[key] }));
}
