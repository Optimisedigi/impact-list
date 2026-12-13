"use server";

import { db } from "@/db";
import { phaseCategoryTargets } from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { targetsSnapshot } from "@/lib/focus-history";
import { ensureBaseline, recordFocusHistory } from "./focus-history";
import { getActiveBusinessPhase, getBusinessPhase } from "@/server/queries/business-phases";

// Targets for one business phase; the active phase when no id is given.
export async function getCurrentTargets(phaseId?: number) {
  const id = phaseId ?? (await getActiveBusinessPhase())?.id;
  if (id === undefined) return [];
  return db.select().from(phaseCategoryTargets).where(eq(phaseCategoryTargets.phaseId, id));
}

export async function upsertCategoryTargets(
  targets: { category: string; targetPercentage: number }[],
  phaseId: number
) {
  const sum = targets.reduce((s, t) => s + t.targetPercentage, 0);
  if (sum !== 100) {
    throw new Error(`Targets must sum to 100%, got ${sum}%`);
  }
  if (!Number.isInteger(phaseId) || !(await getBusinessPhase(phaseId))) {
    throw new Error("Business phase not found");
  }

  await ensureBaseline("category_targets");
  const existing = await db
    .select()
    .from(phaseCategoryTargets)
    .where(eq(phaseCategoryTargets.phaseId, phaseId));
  const updatedAt = new Date().toISOString();
  for (const t of targets) {
    await db
      .insert(phaseCategoryTargets)
      .values({ phaseId, category: t.category, targetPercentage: t.targetPercentage, updatedAt })
      .onConflictDoUpdate({
        target: [phaseCategoryTargets.phaseId, phaseCategoryTargets.category],
        set: { targetPercentage: t.targetPercentage, updatedAt },
      });
  }

  // Targets must sum to 100%, so the submitted list is the whole split.
  await recordFocusHistory(
    "category_targets",
    String(phaseId),
    existing.length > 0 ? "updated" : "created",
    targetsSnapshot(targets)
  );
  revalidatePath("/settings");
  revalidatePath("/focus");
  revalidatePath("/analytics");
}
