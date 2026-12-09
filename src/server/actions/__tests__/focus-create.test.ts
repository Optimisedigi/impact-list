// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// Real SQL in memory: placement depends on how the board queries order rows.
vi.mock("@/db", async () => {
  const { createClient } = await import("@libsql/client");
  const { drizzle } = await import("drizzle-orm/libsql");
  const schema = await import("@/db/schema");
  const client = createClient({ url: ":memory:" });
  return { db: drizzle(client, { schema }), client };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import * as dbModule from "@/db";
import { createFocusTask } from "../tasks";
import { getThisWeekTasks, getTopTasksByLeverage } from "@/server/queries/analytics";

const client = (dbModule as unknown as { client: import("@libsql/client").Client }).client;
const T0 = "2026-01-01T00:00:00.000Z";

async function addTask(fields: Record<string, string | number | null>) {
  const row = { category: "admin", status: "not_started", sort_order: 0, created_at: T0, updated_at: T0, ...fields };
  const cols = Object.keys(row);
  const result = await client.execute({
    sql: `INSERT INTO tasks (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")}) RETURNING id`,
    args: Object.values(row),
  });
  return Number(result.rows[0].id);
}

async function board() {
  const top = await getTopTasksByLeverage(2);
  const topIds = new Set(top.map((t) => t.id));
  const week = (await getThisWeekTasks()).filter((t) => !topIds.has(t.id));
  return { top: top.map((t) => t.title), week: week.map((t) => t.title), topIds: top.map((t) => t.id), weekIds: week.map((t) => t.id) };
}

beforeEach(async () => {
  await client.executeMultiple(`
    DROP TABLE IF EXISTS tasks;
    CREATE TABLE tasks (
      id integer PRIMARY KEY AUTOINCREMENT, title text NOT NULL, description text, category text NOT NULL,
      status text DEFAULT 'not_started' NOT NULL, to_complete text, client text, deadline text,
      estimated_hours real, actual_hours real DEFAULT 0, priority_score integer, leverage_score integer,
      sequence_reason text, growth_phase_id integer, completed_at text, recurring_task_id integer,
      dismissed_from_focus text, unnumbered_in_focus text, starred_at text, notes text, timeline_start text,
      timeline_end text, show_on_timeline integer, sort_order integer DEFAULT 0, created_at text NOT NULL, updated_at text NOT NULL
    );
  `);
  await addTask({ title: "Now task", to_complete: "today", sort_order: 1 });
  await addTask({ title: "Up next task", to_complete: "today", sort_order: 2 });
  await addTask({ title: "Week A", to_complete: "this_week", sort_order: 3 });
  await addTask({ title: "Week B", to_complete: "this_week", sort_order: 4 });
});

async function add(title: string, position: number) {
  const b = await board();
  return createFocusTask({ title, category: "admin", position, existingIds: b.weekIds, topIds: b.topIds });
}

describe("createFocusTask with a board position", () => {
  it("puts a new task at #1 and moves the old #1 down to Up next", async () => {
    await add("Urgent call", 0);
    const b = await board();
    expect(b.top).toEqual(["Urgent call", "Now task"]);
    expect(b.week).toEqual(["Up next task", "Week A", "Week B"]);
  });

  it("puts a new task into Up next", async () => {
    await add("Second thing", 1);
    expect((await board()).top).toEqual(["Now task", "Second thing"]);
  });

  it("puts a new task inside This Week without touching the top cards", async () => {
    await add("Middle of week", 3);
    const b = await board();
    expect(b.top).toEqual(["Now task", "Up next task"]);
    expect(b.week).toEqual(["Week A", "Middle of week", "Week B"]);
  });

  it("adds to the bottom of This Week by default position", async () => {
    await add("Last one", 4);
    expect((await board()).week).toEqual(["Week A", "Week B", "Last one"]);
  });
});
