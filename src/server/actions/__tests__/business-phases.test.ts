// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

// A real database, in memory, so the 0007 migration and phase switching run as SQL.
vi.mock("@/db", async () => {
  const { createClient } = await import("@libsql/client");
  const { drizzle } = await import("drizzle-orm/libsql");
  const schema = await import("@/db/schema");
  const client = createClient({ url: ":memory:" });
  return { db: drizzle(client, { schema }), client };
});

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import * as dbModule from "@/db";
import { activateBusinessPhase, createBusinessPhase, updateBusinessPhase } from "../business-phases";
import { createPhase, setActivePhase } from "../growth-phases";
import { getCurrentTargets, upsertCategoryTargets } from "../category-targets";
import { getActiveGoals, getAllPhases } from "@/server/queries/growth-phases";
import { getActiveBusinessPhase, getAllBusinessPhases } from "@/server/queries/business-phases";

const client = (dbModule as unknown as { client: import("@libsql/client").Client }).client;
const migration = readFileSync("drizzle/0007_add_business_phases.sql", "utf8");

// Tables as they were before 0007, holding live-looking data.
async function resetToPrePhaseDb() {
  await client.executeMultiple(`
    DROP TABLE IF EXISTS phase_category_targets;
    DROP TABLE IF EXISTS focus_history;
    DROP TABLE IF EXISTS growth_phases;
    DROP TABLE IF EXISTS business_phases;
    DROP TABLE IF EXISTS category_targets;
    CREATE TABLE growth_phases (id integer PRIMARY KEY AUTOINCREMENT, name text NOT NULL, description text, focus_areas text,
      timeframe text DEFAULT '90_day' NOT NULL, is_active integer DEFAULT false NOT NULL, sort_order integer DEFAULT 0, created_at text NOT NULL);
    CREATE TABLE category_targets (id integer PRIMARY KEY AUTOINCREMENT, category text NOT NULL UNIQUE, target_percentage integer NOT NULL, updated_at text NOT NULL);
    INSERT INTO growth_phases (name, timeframe, is_active, created_at) VALUES
      ('Land 3 retainers', '90_day', 1, '2026-01-05T00:00:00.000Z'),
      ('Build SOPs', '180_day', 1, '2026-01-06T00:00:00.000Z'),
      ('Old idea', '90_day', 0, '2026-01-07T00:00:00.000Z');
    INSERT INTO category_targets (category, target_percentage, updated_at) VALUES
      ('client_delivery', 60, '2026-02-01T00:00:00.000Z'),
      ('client_growth', 40, '2026-02-01T00:00:00.000Z');
  `);
  await client.executeMultiple(readFileSync("drizzle/0006_add_focus_history.sql", "utf8").replace(/--> statement-breakpoint/g, ""));
}

async function migrate() {
  await client.executeMultiple(migration.replace(/--> statement-breakpoint/g, ""));
}

const targetMap = (rows: { category: string; targetPercentage: number }[]) =>
  Object.fromEntries(rows.map((r) => [r.category, r.targetPercentage]));

beforeEach(async () => {
  await resetToPrePhaseDb();
  await migrate();
});

describe("0007 migration", () => {
  it("puts every existing goal and target into an active Phase 1", async () => {
    const phases = await getAllBusinessPhases();
    expect(phases).toHaveLength(1);
    expect(phases[0]).toMatchObject({ id: 1, name: "Phase 1", isActive: true, startedAt: "2026-01-05T00:00:00.000Z" });

    const goals = await getAllPhases(1);
    expect(goals.map((g) => g.name).sort()).toEqual(["Build SOPs", "Land 3 retainers", "Old idea"]);
    expect((await client.execute("SELECT COUNT(*) AS n FROM growth_phases WHERE phase_id IS NULL")).rows[0].n).toBe(0);

    expect(targetMap(await getCurrentTargets())).toEqual({ client_delivery: 60, client_growth: 40 });
  });

  it("leaves the old category_targets table untouched as a backup", async () => {
    const rows = (await client.execute("SELECT category, target_percentage FROM category_targets ORDER BY category")).rows;
    expect(rows.map((r) => [r.category, r.target_percentage])).toEqual([
      ["client_delivery", 60],
      ["client_growth", 40],
    ]);
  });

  it("adds nothing when run again (apart from the ALTER, which errors harmlessly)", async () => {
    for (const statement of migration.split("--> statement-breakpoint")) {
      if (statement.includes("ALTER TABLE `growth_phases`")) {
        await expect(client.execute(statement)).rejects.toThrow(/duplicate column/i);
      } else {
        await client.execute(statement);
      }
    }
    expect(await getAllBusinessPhases()).toHaveLength(1);
    expect(await getCurrentTargets()).toHaveLength(2);
  });
});

describe("switching business phases", () => {
  it("starts a new phase with copied targets and no goals, and keeps it inactive", async () => {
    const phase2 = await createBusinessPhase({ name: "  Phase 2: Growth ", description: "Hire" });
    expect(phase2).toMatchObject({ name: "Phase 2: Growth", description: "Hire", isActive: false, sortOrder: 1 });
    expect(targetMap(await getCurrentTargets(phase2.id))).toEqual({ client_delivery: 60, client_growth: 40 });
    expect(await getAllPhases(phase2.id)).toEqual([]);
    expect((await getActiveBusinessPhase())?.id).toBe(1);
  });

  it("rejects a blank phase name", async () => {
    await expect(createBusinessPhase({ name: "   " })).rejects.toThrow("Phase name is required");
  });

  it("drives goals and targets from whichever phase is active, and switches back unchanged", async () => {
    const phase2 = await createBusinessPhase({ name: "Phase 2" });
    const goal = await createPhase({ name: "Hire first VA", timeframe: "90_day", phaseId: phase2.id });
    await setActivePhase(goal.id);
    await upsertCategoryTargets(
      [
        { category: "client_delivery", targetPercentage: 30 },
        { category: "client_growth", targetPercentage: 70 },
      ],
      phase2.id
    );

    // Editing an inactive phase does not touch what steers the AI.
    expect((await getActiveGoals()).goal90?.name).toBe("Land 3 retainers");
    expect(targetMap(await getCurrentTargets())).toEqual({ client_delivery: 60, client_growth: 40 });

    await activateBusinessPhase(phase2.id);
    const active = await getAllBusinessPhases();
    expect(active.filter((p) => p.isActive).map((p) => p.id)).toEqual([phase2.id]);
    expect(active.find((p) => p.id === phase2.id)?.startedAt).toBeTruthy();
    const goals2 = await getActiveGoals();
    expect(goals2.goal90?.name).toBe("Hire first VA");
    expect(goals2.goal180).toBeNull();
    expect(targetMap(await getCurrentTargets())).toEqual({ client_delivery: 30, client_growth: 70 });

    await activateBusinessPhase(1);
    const goals1 = await getActiveGoals();
    expect(goals1.goal90?.name).toBe("Land 3 retainers");
    expect(goals1.goal180?.name).toBe("Build SOPs");
    expect(targetMap(await getCurrentTargets())).toEqual({ client_delivery: 60, client_growth: 40 });
  });

  it("keeps one active goal per timeframe within each phase, without touching other phases", async () => {
    const phase2 = await createBusinessPhase({ name: "Phase 2" });
    const a = await createPhase({ name: "A", timeframe: "90_day", phaseId: phase2.id });
    const b = await createPhase({ name: "B", timeframe: "90_day", phaseId: phase2.id });
    await setActivePhase(a.id);
    await setActivePhase(b.id);

    const phase2Goals = await getAllPhases(phase2.id);
    expect(phase2Goals.filter((g) => g.isActive).map((g) => g.name)).toEqual(["B"]);
    const phase1Active = (await getAllPhases(1)).filter((g) => g.isActive).map((g) => g.name).sort();
    expect(phase1Active).toEqual(["Build SOPs", "Land 3 retainers"]);
  });

  it("records phase history: created, renamed, activated and deactivated", async () => {
    const phase2 = await createBusinessPhase({ name: "Phase 2" });
    await updateBusinessPhase(phase2.id, { name: "Phase 2: Growth" });
    await activateBusinessPhase(phase2.id);
    const rows = (
      await client.execute("SELECT entity_key, action FROM focus_history WHERE kind = 'business_phase' ORDER BY id")
    ).rows.map((r) => `${r.entity_key}:${r.action}`);
    expect(rows).toEqual(["1:baseline", "2:created", "2:updated", "1:deactivated", "2:activated"]);
  });
});
