export const FOCUS_KINDS = ["goal", "weekly_priorities", "business_context", "category_targets", "business_phase"] as const;
export type FocusKind = (typeof FOCUS_KINDS)[number];

export const FOCUS_ACTIONS = ["created", "updated", "activated", "deactivated", "deleted", "baseline"] as const;
export type FocusAction = (typeof FOCUS_ACTIONS)[number];

export type FocusSnapshot = Record<string, unknown>;

export interface ChangeLine {
  label: string;
  before: string | null;
  after: string | null;
}

export const FOCUS_KIND_LABELS: Record<FocusKind, string> = {
  goal: "Goal",
  weekly_priorities: "Weekly priorities",
  business_context: "Business context",
  category_targets: "Category targets",
  business_phase: "Business phase",
};

const FIELD_LABELS: Record<Exclude<FocusKind, "category_targets">, Record<string, string>> = {
  goal: {
    name: "Goal",
    description: "Description",
    focusAreas: "Focus areas",
    timeframe: "Timeframe",
    isActive: "Status",
  },
  weekly_priorities: { priorities: "Priorities" },
  business_context: {
    businessName: "Business name",
    businessDescription: "Description",
    toolsUsed: "Tools",
    teamSize: "Team size",
    revenueModel: "Revenue model",
    startDate: "Start date",
  },
  business_phase: {
    name: "Phase",
    description: "Description",
    isActive: "Status",
  },
};

type GoalRow = {
  name: string;
  description: string | null;
  focusAreas: string | null;
  timeframe: string;
  isActive: boolean | null;
  phaseId?: number | null;
};

export function goalSnapshot(row: GoalRow): FocusSnapshot {
  return {
    name: row.name,
    description: row.description ?? null,
    focusAreas: row.focusAreas ?? null,
    timeframe: row.timeframe,
    isActive: Boolean(row.isActive),
    phaseId: row.phaseId ?? null,
  };
}

export function businessPhaseSnapshot(row: {
  name: string;
  description: string | null;
  isActive: boolean | null;
}): FocusSnapshot {
  return {
    name: row.name,
    description: row.description ?? null,
    isActive: Boolean(row.isActive),
  };
}

export function weeklySnapshot(weekStart: string, priorities: string): FocusSnapshot {
  return { weekStart, priorities };
}

export function businessSnapshot(row: {
  businessName: string | null;
  businessDescription: string | null;
  toolsUsed: string | null;
  teamSize: string | null;
  revenueModel: string | null;
  startDate: string | null;
}): FocusSnapshot {
  return {
    businessName: row.businessName ?? "",
    businessDescription: row.businessDescription ?? "",
    toolsUsed: row.toolsUsed ?? "",
    teamSize: row.teamSize ?? "",
    revenueModel: row.revenueModel ?? "",
    startDate: row.startDate ?? "",
  };
}

export function targetsSnapshot(rows: { category: string; targetPercentage: number }[]): FocusSnapshot {
  const sorted = [...rows].sort((a, b) => a.category.localeCompare(b.category));
  return { targets: Object.fromEntries(sorted.map((r) => [r.category, r.targetPercentage])) };
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export function snapshotsEqual(a: FocusSnapshot | null | undefined, b: FocusSnapshot | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  return stableStringify(a) === stableStringify(b);
}

function formatField(kind: FocusKind, field: string, value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if ((kind === "goal" || kind === "business_phase") && field === "isActive") return value ? "Active" : "Inactive";
  if (kind === "goal" && field === "timeframe") {
    return value === "180_day" ? "180 days" : value === "90_day" ? "90 days" : value === "next_phase" ? "Next phase" : String(value);
  }
  return String(value);
}

function targetsOf(snapshot: FocusSnapshot | null): Record<string, number> {
  const targets = snapshot?.targets;
  return targets && typeof targets === "object" ? (targets as Record<string, number>) : {};
}

// The lines that differ between two snapshots of the same thing; prev null means "first seen".
export function describeChange(
  kind: FocusKind,
  prev: FocusSnapshot | null,
  next: FocusSnapshot | null,
  categoryLabels: Record<string, string> = {}
): ChangeLine[] {
  if (kind === "category_targets") {
    const before = targetsOf(prev);
    const after = targetsOf(next);
    const keys = [...new Set([...Object.keys(after), ...Object.keys(before)])];
    return keys
      .filter((k) => before[k] !== after[k])
      .map((k) => ({
        label: categoryLabels[k] ?? k,
        before: before[k] === undefined ? null : `${before[k]}%`,
        after: after[k] === undefined ? null : `${after[k]}%`,
      }));
  }

  const labels = FIELD_LABELS[kind];
  const lines: ChangeLine[] = [];
  for (const [field, label] of Object.entries(labels)) {
    const before = formatField(kind, field, prev?.[field]);
    const after = formatField(kind, field, next?.[field]);
    if (before !== after) lines.push({ label, before, after });
  }
  return lines;
}
