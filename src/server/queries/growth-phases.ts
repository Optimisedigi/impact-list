import { db } from "@/db";
import { growthPhases } from "@/db/schema";
import { eq, and, asc, ne } from "drizzle-orm";
import { getActiveBusinessPhase } from "./business-phases";

export async function getActivePhase() {
  const businessPhase = await getActiveBusinessPhase();
  if (!businessPhase) return null;
  const result = await db
    .select()
    .from(growthPhases)
    // The next phase is a plan for later, never the phase being worked on now.
    .where(
      and(
        eq(growthPhases.isActive, true),
        ne(growthPhases.timeframe, "next_phase"),
        eq(growthPhases.phaseId, businessPhase.id)
      )
    )
    .limit(1);
  return result[0] ?? null;
}

export async function getActiveGoals() {
  const businessPhase = await getActiveBusinessPhase();
  const active = businessPhase
    ? await db
        .select()
        .from(growthPhases)
        .where(and(eq(growthPhases.isActive, true), eq(growthPhases.phaseId, businessPhase.id)))
        .orderBy(asc(growthPhases.timeframe))
    : [];
  const goal90 = active.find((p) => p.timeframe === "90_day") ?? null;
  const goal180 = active.find((p) => p.timeframe === "180_day") ?? null;
  const goalNext = active.find((p) => p.timeframe === "next_phase") ?? null;
  return { goal90, goal180, goalNext };
}

export async function getAllPhases(phaseId?: number) {
  const query = db.select().from(growthPhases);
  const scoped = phaseId === undefined ? query : query.where(eq(growthPhases.phaseId, phaseId));
  return scoped.orderBy(asc(growthPhases.timeframe), asc(growthPhases.sortOrder));
}
