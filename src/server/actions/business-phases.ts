"use server";

import { db } from "@/db";
import { businessPhases, phaseCategoryTargets } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { businessPhaseSnapshot, targetsSnapshot } from "@/lib/focus-history";
import { ensureBaseline, recordFocusHistory } from "./focus-history";
import { getActiveBusinessPhase, getAllBusinessPhases, getBusinessPhase } from "@/server/queries/business-phases";

function cleanName(name: unknown): string {
  const trimmed = typeof name === "string" ? name.trim() : "";
  if (!trimmed) throw new Error("Phase name is required");
  if (trimmed.length > 120) throw new Error("Phase name must be 120 characters or fewer");
  return trimmed;
}

function cleanDescription(description: unknown): string | null {
  const trimmed = typeof description === "string" ? description.trim() : "";
  return trimmed || null;
}

function revalidatePhasePages() {
  revalidatePath("/settings");
  revalidatePath("/focus");
  revalidatePath("/analytics");
}

// A new phase starts with the active phase's targets and no goals; it is not active until switched on.
export async function createBusinessPhase(data: { name: string; description?: string }) {
  const name = cleanName(data.name);
  const description = cleanDescription(data.description);
  await ensureBaseline("business_phase");

  const [existing, source] = await Promise.all([getAllBusinessPhases(), getActiveBusinessPhase()]);
  const sortOrder = existing.reduce((max, p) => Math.max(max, p.sortOrder), -1) + 1;

  const [phase] = await db
    .insert(businessPhases)
    .values({ name, description, isActive: false, sortOrder })
    .returning();
  if (!phase) throw new Error("Could not create phase");

  if (source) {
    const sourceTargets = await db
      .select()
      .from(phaseCategoryTargets)
      .where(eq(phaseCategoryTargets.phaseId, source.id));
    if (sourceTargets.length > 0) {
      await db.insert(phaseCategoryTargets).values(
        sourceTargets.map((t) => ({
          phaseId: phase.id,
          category: t.category,
          targetPercentage: t.targetPercentage,
        }))
      );
      await recordFocusHistory("category_targets", String(phase.id), "created", targetsSnapshot(sourceTargets));
    }
  }

  await recordFocusHistory("business_phase", String(phase.id), "created", businessPhaseSnapshot(phase));
  revalidatePath("/settings");
  return phase;
}

export async function updateBusinessPhase(id: number, data: { name?: string; description?: string }) {
  const updates: { name?: string; description?: string | null } = {};
  if (data.name !== undefined) updates.name = cleanName(data.name);
  if (data.description !== undefined) updates.description = cleanDescription(data.description);
  if (Object.keys(updates).length === 0) return getBusinessPhase(id);

  await ensureBaseline("business_phase");
  const [phase] = await db.update(businessPhases).set(updates).where(eq(businessPhases.id, id)).returning();
  if (!phase) throw new Error("Phase not found");
  await recordFocusHistory("business_phase", String(id), "updated", businessPhaseSnapshot(phase));
  revalidatePhasePages();
  return phase;
}

export async function activateBusinessPhase(id: number) {
  const phase = await getBusinessPhase(id);
  if (!phase) throw new Error("Phase not found");

  await ensureBaseline("business_phase");
  const all = await getAllBusinessPhases();
  const previouslyActive = all.filter((p) => p.isActive && p.id !== id);

  // One statement, so there is never a moment with zero or two active phases.
  await db.update(businessPhases).set({ isActive: sql`(${businessPhases.id} = ${id})` });
  if (!phase.startedAt) {
    await db.update(businessPhases).set({ startedAt: new Date().toISOString() }).where(eq(businessPhases.id, id));
  }

  for (const old of previouslyActive) {
    await recordFocusHistory("business_phase", String(old.id), "deactivated", businessPhaseSnapshot({ ...old, isActive: false }));
  }
  if (!phase.isActive) {
    await recordFocusHistory("business_phase", String(id), "activated", businessPhaseSnapshot({ ...phase, isActive: true }));
  }
  revalidatePhasePages();
}
