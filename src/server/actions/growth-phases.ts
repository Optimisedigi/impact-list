"use server";

import { db } from "@/db";
import { growthPhases } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { ensureBaseline, recordFocusHistory } from "./focus-history";
import { goalSnapshot } from "@/lib/focus-history";
import { isGoalTimeframe } from "@/lib/goals";

export async function createPhase(data: {
  name: string;
  description?: string;
  focusAreas?: string;
  timeframe?: string;
}) {
  await ensureBaseline("goal");
  const result = await db
    .insert(growthPhases)
    .values({
      name: data.name,
      description: data.description || null,
      focusAreas: data.focusAreas || null,
      timeframe: isGoalTimeframe(data.timeframe) ? data.timeframe : "90_day",
    })
    .returning();
  if (result[0]) await recordFocusHistory("goal", String(result[0].id), "created", goalSnapshot(result[0]));
  revalidatePath("/settings");
  return result[0];
}

export async function updatePhase(
  id: number,
  data: { name?: string; description?: string; focusAreas?: string; timeframe?: string }
) {
  const { timeframe, ...rest } = data;
  const updates: Record<string, unknown> = { ...rest };
  if (isGoalTimeframe(timeframe)) updates.timeframe = timeframe;
  await ensureBaseline("goal");
  const result = await db
    .update(growthPhases)
    .set(updates)
    .where(eq(growthPhases.id, id))
    .returning();
  if (result[0]) await recordFocusHistory("goal", String(id), "updated", goalSnapshot(result[0]));
  revalidatePath("/settings");
  revalidatePath("/focus");
  return result[0];
}

export async function setActivePhase(id: number) {
  // Get the phase to know its timeframe
  const [phase] = await db.select().from(growthPhases).where(eq(growthPhases.id, id));
  if (!phase) return;

  await ensureBaseline("goal");
  const previouslyActive = await db
    .select()
    .from(growthPhases)
    .where(and(eq(growthPhases.timeframe, phase.timeframe), eq(growthPhases.isActive, true)));

  // Deactivate only phases with the same timeframe (so you can have one active 90-day AND one active 180-day)
  await db
    .update(growthPhases)
    .set({ isActive: false })
    .where(eq(growthPhases.timeframe, phase.timeframe));

  // Activate the selected one
  await db
    .update(growthPhases)
    .set({ isActive: true })
    .where(eq(growthPhases.id, id));

  for (const old of previouslyActive) {
    if (old.id === id) continue;
    await recordFocusHistory("goal", String(old.id), "deactivated", goalSnapshot({ ...old, isActive: false }));
  }
  await recordFocusHistory("goal", String(id), "activated", goalSnapshot({ ...phase, isActive: true }));
  revalidatePath("/settings");
  revalidatePath("/focus");
}

export async function deletePhase(id: number) {
  await ensureBaseline("goal");
  const deleted = await db.delete(growthPhases).where(eq(growthPhases.id, id)).returning();
  for (const row of deleted ?? []) {
    await recordFocusHistory("goal", String(row.id), "deleted", goalSnapshot(row));
  }
  revalidatePath("/settings");
}
