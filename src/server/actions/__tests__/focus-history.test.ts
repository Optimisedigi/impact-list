// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// A real database, in memory: ordering, paging and the no-op check are SQL.
vi.mock("@/db", async () => {
  const { createClient } = await import("@libsql/client");
  const { drizzle } = await import("drizzle-orm/libsql");
  const schema = await import("@/db/schema");
  const client = createClient({ url: ":memory:" });
  return { db: drizzle(client, { schema }), client };
});

import * as dbModule from "@/db";
import { ensureBaseline, getFocusHistory, recordFocusHistory } from "../focus-history";

const client = (dbModule as unknown as { client: import("@libsql/client").Client }).client;

async function resetDb({ withHistory = true } = {}) {
  await client.executeMultiple(`
    DROP TABLE IF EXISTS focus_history;
    DROP TABLE IF EXISTS growth_phases;
    DROP TABLE IF EXISTS weekly_priorities;
    DROP TABLE IF EXISTS business_context;
    DROP TABLE IF EXISTS category_targets;
    DROP TABLE IF EXISTS phase_category_targets;
    DROP TABLE IF EXISTS business_phases;
    CREATE TABLE growth_phases (id integer PRIMARY KEY AUTOINCREMENT, name text NOT NULL, description text, focus_areas text,
      timeframe text DEFAULT '90_day' NOT NULL, is_active integer DEFAULT false NOT NULL, sort_order integer DEFAULT 0, created_at text NOT NULL);
    CREATE TABLE weekly_priorities (id integer PRIMARY KEY AUTOINCREMENT, week_start text NOT NULL UNIQUE, priorities text NOT NULL,
      created_at text NOT NULL, updated_at text NOT NULL);
    CREATE TABLE business_context (id integer PRIMARY KEY AUTOINCREMENT, business_name text, business_description text, tools_used text,
      team_size text, revenue_model text, start_date text, updated_at text NOT NULL);
    CREATE TABLE category_targets (id integer PRIMARY KEY AUTOINCREMENT, category text NOT NULL UNIQUE, target_percentage integer NOT NULL, updated_at text NOT NULL);
  `);
  const { readFileSync: read } = await import("node:fs");
  await client.executeMultiple(read("drizzle/0007_add_business_phases.sql", "utf8").replace(/--> statement-breakpoint/g, ""));
  if (withHistory) {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync("drizzle/0006_add_focus_history.sql", "utf8").replace(/--> statement-breakpoint/g, "");
    await client.executeMultiple(sql);
  }
}

const historyRows = async () =>
  (await client.execute("SELECT kind, entity_key, action, snapshot, changed_at FROM focus_history ORDER BY id")).rows;

beforeEach(async () => {
  await resetDb();
  vi.restoreAllMocks();
});

describe("recordFocusHistory", () => {
  it("stores a dated full snapshot", async () => {
    expect(await recordFocusHistory("weekly_priorities", "2026-12-07", "created", { weekStart: "2026-12-07", priorities: "Ship v2" })).toBe(true);
    const rows = await historyRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].action).toBe("created");
    expect(JSON.parse(String(rows[0].snapshot))).toEqual({ weekStart: "2026-12-07", priorities: "Ship v2" });
    expect(String(rows[0].changed_at)).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
  });

  it("skips a save that changed nothing, but keeps real changes", async () => {
    await recordFocusHistory("business_context", "current", "created", { businessName: "Acme", teamSize: "5" });
    expect(await recordFocusHistory("business_context", "current", "updated", { teamSize: "5", businessName: "Acme" })).toBe(false);
    expect(await recordFocusHistory("business_context", "current", "updated", { businessName: "Acme", teamSize: "6" })).toBe(true);
    expect(await historyRows()).toHaveLength(2);
  });

  it("always records a deletion, even with the same snapshot", async () => {
    const goal = { name: "Grow", description: null, focusAreas: null, timeframe: "90_day", isActive: false };
    await recordFocusHistory("goal", "1", "created", goal);
    expect(await recordFocusHistory("goal", "1", "deleted", goal)).toBe(true);
  });

  it("does not throw when the table is missing", async () => {
    await resetDb({ withHistory: false });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(recordFocusHistory("goal", "1", "created", { name: "x" })).resolves.toBe(false);
    expect(spy).toHaveBeenCalled();
  });
});

describe("ensureBaseline", () => {
  it("keeps every existing week once, dated by its own updated_at", async () => {
    await client.execute(`INSERT INTO weekly_priorities (week_start, priorities, created_at, updated_at) VALUES
      ('2026-11-30', 'Close Q4 deals', '2026-11-30T09:00:00.000Z', '2026-12-01T10:00:00.000Z'),
      ('2026-12-07', 'Hire a VA', '2026-12-07T09:00:00.000Z', '2026-12-07T09:30:00.000Z')`);
    await ensureBaseline("weekly_priorities");
    await ensureBaseline("weekly_priorities");
    const rows = await historyRows();
    expect(rows.map((r) => [r.entity_key, r.action, r.changed_at])).toEqual([
      ["2026-11-30", "baseline", "2026-12-01T10:00:00.000Z"],
      ["2026-12-07", "baseline", "2026-12-07T09:30:00.000Z"],
    ]);
  });

  it("stores goals and the whole target split", async () => {
    await client.execute(`INSERT INTO growth_phases (name, timeframe, is_active, created_at) VALUES ('Grow to 10 clients', '90_day', 1, '2026-01-01')`);
    await client.execute(`INSERT INTO phase_category_targets (phase_id, category, target_percentage, updated_at) VALUES
      (1, 'client_growth', 60, '2026-02-01T00:00:00.000Z'), (1, 'admin', 40, '2026-03-01T00:00:00.000Z')`);
    await client.execute(`INSERT INTO business_phases (name, is_active, sort_order, created_at) VALUES ('Phase 2', 0, 1, '2026-04-01')`);
    await client.execute(`INSERT INTO phase_category_targets (phase_id, category, target_percentage, updated_at) VALUES
      (2, 'admin', 100, '2026-04-02T00:00:00.000Z')`);
    await ensureBaseline("goal");
    await ensureBaseline("category_targets");
    const rows = await historyRows();
    expect(JSON.parse(String(rows[0].snapshot))).toMatchObject({ name: "Grow to 10 clients", isActive: true });
    // One target split per business phase, keyed by phase id.
    expect(rows.slice(1).map((r) => [r.entity_key, r.changed_at, JSON.parse(String(r.snapshot))])).toEqual([
      ["1", "2026-03-01T00:00:00.000Z", { targets: { admin: 40, client_growth: 60 } }],
      ["2", "2026-04-02T00:00:00.000Z", { targets: { admin: 100 } }],
    ]);
  });

  it("adds nothing when the kind already has history", async () => {
    await recordFocusHistory("business_context", "current", "created", { businessName: "Acme" });
    await client.execute(`INSERT INTO business_context (business_name, updated_at) VALUES ('Acme', '2026-01-01')`);
    await ensureBaseline("business_context");
    expect(await historyRows()).toHaveLength(1);
  });
});

describe("getFocusHistory", () => {
  it("pages newest first, filters by kind and pairs each entry with its previous copy", async () => {
    await client.execute(`UPDATE business_phases SET started_at = '2025-06-01T00:00:00.000Z'`);
    await client.execute(`INSERT INTO business_context (business_name, team_size, updated_at) VALUES ('Acme', '5', '2026-01-01T00:00:00.000Z')`);
    await recordFocusHistory("category_targets", "current", "created", { targets: { admin: 100 } });
    await ensureBaseline("business_context");
    await recordFocusHistory("business_context", "current", "updated", { businessName: "Acme", teamSize: "6" });
    await recordFocusHistory("category_targets", "current", "updated", { targets: { admin: 50, client_growth: 50 } });

    const first = await getFocusHistory({ limit: 2 });
    expect(first.needsMigration).toBe(false);
    expect(first.entries.map((e) => [e.kind, e.action])).toEqual([
      ["category_targets", "updated"],
      ["business_context", "updated"],
    ]);
    expect(first.entries[0].previous).toEqual({ targets: { admin: 100 } });
    expect(first.nextCursor).not.toBeNull();

    // The business baseline was stored before the update, so the update has a "before".
    const second = await getFocusHistory({ limit: 2, before: first.nextCursor! });
    expect(second.entries.map((e) => [e.kind, e.action])).toEqual([
      ["category_targets", "created"],
      ["business_context", "baseline"],
    ]);
    const third = await getFocusHistory({ limit: 2, before: second.nextCursor! });
    expect(third.entries.map((e) => [e.kind, e.action, e.changedAt])).toEqual([
      ["business_phase", "baseline", "2025-06-01T00:00:00.000Z"],
    ]);
    expect(third.nextCursor).toBeNull();

    const onlyBusiness = await getFocusHistory({ kind: "business_context" });
    expect(onlyBusiness.entries).toHaveLength(2);
    expect(onlyBusiness.entries[0].previous).toMatchObject({ businessName: "Acme", teamSize: "5" });
  });

  it("reports a missing table instead of failing", async () => {
    await resetDb({ withHistory: false });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await getFocusHistory()).toEqual({ entries: [], nextCursor: null, needsMigration: true });
  });
});
