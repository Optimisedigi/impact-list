"use server";

import { db } from "@/db";
import { categoryTargets } from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { targetsSnapshot } from "@/lib/focus-history";
import { ensureBaseline, recordFocusHistory } from "./focus-history";

export async function getCurrentTargets() {
  return db.select().from(categoryTargets);
}

export async function upsertCategoryTargets(
  targets: { category: string; targetPercentage: number }[]
) {
  const sum = targets.reduce((s, t) => s + t.targetPercentage, 0);
  if (sum !== 100) {
    throw new Error(`Targets must sum to 100%, got ${sum}%`);
  }

  await ensureBaseline("category_targets");
  let hadTargets = false;
  for (const t of targets) {
    const existing = await db
      .select()
      .from(categoryTargets)
      .where(eq(categoryTargets.category, t.category as typeof categoryTargets.category.enumValues[number]));

    if (existing.length > 0) {
      hadTargets = true;
      await db
        .update(categoryTargets)
        .set({
          targetPercentage: t.targetPercentage,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(categoryTargets.category, t.category as typeof categoryTargets.category.enumValues[number]));
    } else {
      await db.insert(categoryTargets).values({
        category: t.category as typeof categoryTargets.category.enumValues[number],
        targetPercentage: t.targetPercentage,
      });
    }
  }

  // Targets must sum to 100%, so the submitted list is the whole split.
  await recordFocusHistory("category_targets", "current", hadTargets ? "updated" : "created", targetsSnapshot(targets));
  revalidatePath("/settings");
  revalidatePath("/focus");
}
