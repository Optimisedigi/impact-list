import { db } from "@/db";
import { businessPhases } from "@/db/schema";
import { asc, desc, eq } from "drizzle-orm";

// The phase that steers AI scoring, Focus and Analytics. Falls back to the first
// phase so a missing active flag never hides every goal and target.
export async function getActiveBusinessPhase() {
  const [active] = await db
    .select()
    .from(businessPhases)
    .where(eq(businessPhases.isActive, true))
    .orderBy(desc(businessPhases.id))
    .limit(1);
  if (active) return active;
  const [first] = await db
    .select()
    .from(businessPhases)
    .orderBy(asc(businessPhases.sortOrder), asc(businessPhases.id))
    .limit(1);
  return first ?? null;
}

export async function getAllBusinessPhases() {
  return db.select().from(businessPhases).orderBy(asc(businessPhases.sortOrder), asc(businessPhases.id));
}

export async function getBusinessPhase(id: number) {
  const [row] = await db.select().from(businessPhases).where(eq(businessPhases.id, id)).limit(1);
  return row ?? null;
}
