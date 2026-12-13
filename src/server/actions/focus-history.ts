// Plain server module (not "use server"): only actions and pages call these, so the
// raw insert is never exposed as a client-callable endpoint.
import { db } from "@/db";
import { businessContext, businessPhases, focusHistory, growthPhases, phaseCategoryTargets, weeklyPriorities } from "@/db/schema";
import { and, desc, eq, inArray, lt, or } from "drizzle-orm";
import { FOCUS_KINDS, businessPhaseSnapshot, businessSnapshot, goalSnapshot, snapshotsEqual, targetsSnapshot, weeklySnapshot } from "@/lib/focus-history";
import type { FocusAction, FocusKind, FocusSnapshot } from "@/lib/focus-history";

export interface FocusHistoryEntry {
  id: number;
  kind: FocusKind;
  entityKey: string;
  action: FocusAction;
  changedAt: string;
  snapshot: FocusSnapshot;
  previous: FocusSnapshot | null;
}

export interface FocusHistoryPage {
  entries: FocusHistoryEntry[];
  nextCursor: string | null;
  needsMigration: boolean;
}

function isMissingTable(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth++) {
    if (current instanceof Error && /no such table/i.test(current.message)) return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

function parseSnapshot(text: string): FocusSnapshot {
  try {
    return JSON.parse(text) as FocusSnapshot;
  } catch {
    return {};
  }
}

// Saves a dated copy unless nothing changed since the last copy. Never throws:
// history must not block the user's save.
export async function recordFocusHistory(
  kind: FocusKind,
  entityKey: string,
  action: FocusAction,
  snapshot: FocusSnapshot
): Promise<boolean> {
  try {
    const [latest] = await db
      .select()
      .from(focusHistory)
      .where(and(eq(focusHistory.kind, kind), eq(focusHistory.entityKey, entityKey)))
      .orderBy(desc(focusHistory.changedAt), desc(focusHistory.id))
      .limit(1);
    if (latest && action !== "deleted" && snapshotsEqual(parseSnapshot(latest.snapshot), snapshot)) {
      return false;
    }
    await db.insert(focusHistory).values({
      kind,
      entityKey,
      action,
      snapshot: JSON.stringify(snapshot),
      changedAt: new Date().toISOString(),
    });
    return true;
  } catch (error) {
    console.error(`[focus-history] could not record ${kind} ${entityKey}:`, error);
    return false;
  }
}

async function currentState(kind: FocusKind): Promise<{ entityKey: string; snapshot: FocusSnapshot; changedAt: string }[]> {
  const now = new Date().toISOString();
  switch (kind) {
    case "goal": {
      const rows = await db.select().from(growthPhases);
      return rows.map((r) => ({ entityKey: String(r.id), snapshot: goalSnapshot(r), changedAt: now }));
    }
    case "weekly_priorities": {
      const rows = await db.select().from(weeklyPriorities);
      return rows.map((r) => ({
        entityKey: r.weekStart,
        snapshot: weeklySnapshot(r.weekStart, r.priorities),
        changedAt: r.updatedAt || now,
      }));
    }
    case "business_context": {
      const [row] = await db.select().from(businessContext).limit(1);
      return row ? [{ entityKey: "current", snapshot: businessSnapshot(row), changedAt: row.updatedAt || now }] : [];
    }
    case "category_targets": {
      const rows = await db.select().from(phaseCategoryTargets);
      const byPhase = new Map<number, typeof rows>();
      for (const r of rows) byPhase.set(r.phaseId, [...(byPhase.get(r.phaseId) ?? []), r]);
      return [...byPhase].map(([phaseId, phaseRows]) => {
        const latest = phaseRows.reduce((max, r) => (r.updatedAt > max ? r.updatedAt : max), "");
        return { entityKey: String(phaseId), snapshot: targetsSnapshot(phaseRows), changedAt: latest || now };
      });
    }
    case "business_phase": {
      const rows = await db.select().from(businessPhases);
      return rows.map((r) => ({
        entityKey: String(r.id),
        snapshot: businessPhaseSnapshot(r),
        changedAt: r.startedAt || r.createdAt || now,
      }));
    }
  }
}

// The first time a kind is touched, keep what exists today so the first change has a "before".
export async function ensureBaseline(kind: FocusKind): Promise<void> {
  try {
    const existing = await db
      .select({ id: focusHistory.id })
      .from(focusHistory)
      .where(eq(focusHistory.kind, kind))
      .limit(1);
    if (existing.length > 0) return;
    const states = await currentState(kind);
    if (states.length === 0) return;
    await db.insert(focusHistory).values(
      states.map((s) => ({
        kind,
        entityKey: s.entityKey,
        action: "baseline" as const,
        snapshot: JSON.stringify(s.snapshot),
        changedAt: s.changedAt,
      }))
    );
  } catch (error) {
    // A missing table is reported once by getFocusHistory; no need to log it per kind.
    if (isMissingTable(error)) return;
    console.error(`[focus-history] could not store baseline for ${kind}:`, error);
  }
}

function parseCursor(cursor: string | undefined): { changedAt: string; id: number } | null {
  if (!cursor) return null;
  const split = cursor.lastIndexOf("|");
  const id = Number(cursor.slice(split + 1));
  if (split <= 0 || !Number.isInteger(id)) return null;
  return { changedAt: cursor.slice(0, split), id };
}

export async function getFocusHistory({
  kind,
  before,
  limit = 50,
}: { kind?: FocusKind; before?: string; limit?: number } = {}): Promise<FocusHistoryPage> {
  const kinds = kind ? [kind] : [...FOCUS_KINDS];
  const pageSize = Math.min(Math.max(Math.floor(limit), 1), 200);
  try {
    for (const k of kinds) await ensureBaseline(k);

    const cursor = parseCursor(before);
    const conditions = [inArray(focusHistory.kind, kinds)];
    if (cursor) {
      conditions.push(
        or(
          lt(focusHistory.changedAt, cursor.changedAt),
          and(eq(focusHistory.changedAt, cursor.changedAt), lt(focusHistory.id, cursor.id))
        )!
      );
    }
    const rows = await db
      .select()
      .from(focusHistory)
      .where(and(...conditions))
      .orderBy(desc(focusHistory.changedAt), desc(focusHistory.id))
      .limit(pageSize + 1);

    const page = rows.slice(0, pageSize);
    const last = page[page.length - 1];
    const nextCursor = rows.length > pageSize && last ? `${last.changedAt}|${last.id}` : null;

    // Each entry's "before" is the previous copy of the same goal / week / setting.
    const pairs = [...new Map(page.map((r) => [`${r.kind}:${r.entityKey}`, r])).values()];
    const related = pairs.length
      ? await db
          .select()
          .from(focusHistory)
          .where(or(...pairs.map((r) => and(eq(focusHistory.kind, r.kind), eq(focusHistory.entityKey, r.entityKey)))))
          .orderBy(desc(focusHistory.changedAt), desc(focusHistory.id))
      : [];
    const byKey = new Map<string, typeof related>();
    for (const r of related) {
      const key = `${r.kind}:${r.entityKey}`;
      byKey.set(key, [...(byKey.get(key) ?? []), r]);
    }

    const entries = page.map((r): FocusHistoryEntry => {
      const siblings = byKey.get(`${r.kind}:${r.entityKey}`) ?? [];
      const prev = siblings[siblings.findIndex((s) => s.id === r.id) + 1];
      return {
        id: r.id,
        kind: r.kind,
        entityKey: r.entityKey,
        action: r.action,
        changedAt: r.changedAt,
        snapshot: parseSnapshot(r.snapshot),
        previous: prev && r.action !== "baseline" ? parseSnapshot(prev.snapshot) : null,
      };
    });
    return { entries, nextCursor, needsMigration: false };
  } catch (error) {
    if (isMissingTable(error)) return { entries: [], nextCursor: null, needsMigration: true };
    throw error;
  }
}
