// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// A real database, in memory: the API's guarded writes and ordering are SQL, so stubs would prove nothing.
vi.mock("@/db", async () => {
  const { createClient } = await import("@libsql/client");
  const { drizzle } = await import("drizzle-orm/libsql");
  const schema = await import("@/db/schema");
  const client = createClient({ url: ":memory:" });
  return { db: drizzle(client, { schema }), client };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import * as dbModule from "@/db";
import * as api from "./tasks-api";

const client = (dbModule as unknown as { client: import("@libsql/client").Client }).client;
const T0 = "2026-01-01T00:00:00.000Z";

async function resetDb() {
  await client.executeMultiple(`
    DROP TABLE IF EXISTS tasks;
    DROP TABLE IF EXISTS api_requests;
    CREATE TABLE tasks (
      id integer PRIMARY KEY AUTOINCREMENT, title text NOT NULL, description text, category text NOT NULL,
      status text DEFAULT 'not_started' NOT NULL, to_complete text, client text, deadline text,
      estimated_hours real, actual_hours real DEFAULT 0, priority_score integer, leverage_score integer,
      sequence_reason text, growth_phase_id integer, completed_at text, recurring_task_id integer,
      dismissed_from_focus text, unnumbered_in_focus text, starred_at text, notes text,
      sort_order integer DEFAULT 0, created_at text NOT NULL, updated_at text NOT NULL
    );
    CREATE TABLE api_requests (key text PRIMARY KEY NOT NULL, op text NOT NULL, status integer DEFAULT 0 NOT NULL, body text, created_at text NOT NULL);
  `);
}

async function addTask(fields: Record<string, string | number | null>) {
  const row = { category: "admin", status: "not_started", sort_order: 0, created_at: T0, updated_at: T0, ...fields };
  const cols = Object.keys(row);
  const result = await client.execute({
    sql: `INSERT INTO tasks (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")}) RETURNING id`,
    args: Object.values(row),
  });
  return Number(result.rows[0].id);
}

type Summary = { id: number; title: string; position: number | null; updatedAt: string; priorityScore: number | null };
type Board = { top: Summary[]; thisWeek: Summary[] };
const titles = (list: Summary[]) => list.map((t) => t.title);

async function seedBoard() {
  const ids = {
    a: await addTask({ title: "Send invoices", to_complete: "today", sort_order: 2 }),
    b: await addTask({ title: "Call accountant", to_complete: "today", sort_order: 1 }),
    c: await addTask({ title: "Write proposal", leverage_score: 9 }),
    d: await addTask({ title: "Newsletter", to_complete: "this_week", sort_order: 5 }),
    e: await addTask({ title: "Someday idea", deadline: "2099-01-01" }),
    done: await addTask({ title: "Old invoices", status: "done", to_complete: "today" }),
  };
  return ids;
}

beforeEach(async () => {
  await resetDb();
});

describe("auth", () => {
  it("refuses without a configured token, a header or the right token", () => {
    expect(api.checkAuth("Bearer x", undefined)?.status).toBe(500);
    expect(api.checkAuth(null, "secret")?.status).toBe(401);
    expect(api.checkAuth("Basic secret", "secret")?.status).toBe(401);
    expect(api.checkAuth("Bearer wrong", "secret")).toEqual(api.errorResponse("unauthorized", "Invalid token"));
    expect(api.checkAuth("Bearer secret", "secret")).toBeNull();
  });
});

describe("reads", () => {
  it("answers the Focus board in the website's order, numbered top cards first", async () => {
    const ids = await seedBoard();
    const { status, body } = await api.focus();
    const board = body as Board;
    expect(status).toBe(200);
    expect(titles(board.top)).toEqual(["Call accountant", "Send invoices", "Write proposal"]);
    expect(titles(board.thisWeek)).toEqual(["Newsletter"]);
    expect([...board.top, ...board.thisWeek].map((t) => t.position)).toEqual([1, 2, 3, 4]);
    const off = (await api.get(ids.e)).body as { task: Summary };
    expect(off.task.position).toBeNull();
  });

  it("finds open tasks by title, an exact match first, never a done one", async () => {
    await seedBoard();
    await addTask({ title: "Invoices" });
    const { body } = await api.find("invoices", null);
    expect(titles((body as { tasks: Summary[] }).tasks)).toEqual(["Invoices", "Send invoices"]);
    await expect(api.handle("find", () => api.find("", null))).resolves.toMatchObject({ status: 400 });
    await expect(api.handle("find", () => api.find("x", "99"))).resolves.toMatchObject({ status: 400 });
  });

  it("a missing task is not_found", async () => {
    await expect(api.handle("get", () => api.get(404))).resolves.toEqual(api.errorResponse("not_found", "No task 404"));
  });
});

describe("writes", () => {
  it("creates with impact-list's default category and the given priority", async () => {
    const { status, body } = await api.create({ title: "Book flights", priorityScore: 7, toComplete: "this_week" });
    expect(status).toBe(201);
    expect((body as { task: Summary & { category: string } }).task).toMatchObject({ title: "Book flights", category: "client_delivery", priorityScore: 7 });
    await expect(api.handle("create", () => api.create({ title: " " }))).resolves.toMatchObject({ status: 400 });
    await expect(api.handle("create", () => api.create({ title: "x", priorityScore: 11 }))).resolves.toMatchObject({ status: 400 });
  });

  it("updates priority, status, due date, title and notes when the version matches", async () => {
    const ids = await seedBoard();
    const fields = { priorityScore: 8, status: "in_progress", deadline: "2026-12-05", title: "Send all invoices", notes: "ask Sam" };
    const { body } = await api.update(ids.a, { expectedUpdatedAt: T0, fields });
    const task = (body as { task: Summary & { notes: string; status: string; deadline: string } }).task;
    expect(task).toMatchObject({ ...fields, id: ids.a });
    expect(task.updatedAt).not.toBe(T0);
  });

  it("a stale version is a conflict and changes nothing; status done goes through complete", async () => {
    const ids = await seedBoard();
    const stale = await api.handle("update", () => api.update(ids.a, { expectedUpdatedAt: "long ago", fields: { title: "x" } }));
    expect(stale).toEqual(api.errorResponse("conflict", '"Send invoices" changed since you asked'));
    expect(((await api.get(ids.a)).body as { task: Summary }).task.title).toBe("Send invoices");
    const done = await api.handle("update", () => api.update(ids.a, { expectedUpdatedAt: T0, fields: { status: "done" } }));
    expect(done.status).toBe(400);
  });

  it("completes once, guarded by the version", async () => {
    const ids = await seedBoard();
    expect(await api.handle("complete", () => api.complete(ids.a, { expectedUpdatedAt: "old" }))).toMatchObject({ status: 409 });
    const { body } = await api.complete(ids.a, { expectedUpdatedAt: T0 });
    expect((body as { task: { status: string } }).task.status).toBe("done");
    expect(await api.handle("complete", () => api.complete(ids.a, { expectedUpdatedAt: T0 }))).toMatchObject({ status: 400 });
  });

  it("moves on the board and puts on or takes off focus", async () => {
    const ids = await seedBoard();
    const moved = (await api.move(ids.d, { position: 1 })).body as { focus: Board };
    expect(moved.focus.top[0].title).toBe("Newsletter");
    const off = (await api.setFocus(ids.d, { slot: "off" })).body as { focus: Board };
    expect(titles([...off.focus.top, ...off.focus.thisWeek])).not.toContain("Newsletter");
    const week = (await api.setFocus(ids.e, { slot: "this_week" })).body as { focus: Board };
    expect(titles(week.focus.thisWeek)).toContain("Someday idea");
    const top = (await api.setFocus(ids.e, { slot: "top" })).body as { focus: Board };
    expect(titles(top.focus.top)).toContain("Someday idea");
    expect(top.focus.top[0].title).toBe("Call accountant");
  });
});

describe("idempotency", () => {
  it("a repeated key answers the first result and creates nothing more", async () => {
    const first = await api.once("k1", "create", () => api.create({ title: "Once only" }));
    const again = await api.once("k1", "create", () => api.create({ title: "Once only" }));
    expect(again).toEqual(first);
    const count = await client.execute("SELECT count(*) AS n FROM tasks WHERE title = 'Once only'");
    expect(Number(count.rows[0].n)).toBe(1);
  });

  it("needs a key, refuses one reused for another change, and holds one still running", async () => {
    expect((await api.once(null, "create", api.focus)).status).toBe(400);
    await api.once("k2", "create", () => api.create({ title: "A" }));
    expect((await api.once("k2", "update:1", api.focus)).status).toBe(400);
    await client.execute({ sql: "INSERT INTO api_requests (key, op, status, created_at) VALUES ('k3', 'create', 0, ?)", args: [new Date().toISOString()] });
    expect(await api.once("k3", "create", api.focus)).toMatchObject({ status: 409 });
  });

  it("a refused or failed write is not stored, so the retry runs; a dead first attempt is taken over", async () => {
    const run = vi.fn().mockResolvedValueOnce(api.errorResponse("conflict", "no")).mockResolvedValueOnce({ status: 200, body: { ok: 1 } });
    expect((await api.once("k4", "complete:1", run)).status).toBe(409);
    expect((await api.once("k4", "complete:1", run)).status).toBe(200);
    await expect(api.once("k5", "create", () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect((await api.once("k5", "create", api.focus)).status).toBe(200);
    const old = new Date(Date.now() - 10 * 60_000).toISOString();
    await client.execute({ sql: "INSERT INTO api_requests (key, op, status, created_at) VALUES ('k6', 'create', 0, ?)", args: [old] });
    expect((await api.once("k6", "create", api.focus)).status).toBe(200);
  });

  it("prunes answers older than a week", async () => {
    const old = new Date(Date.now() - 8 * 24 * 3600_000).toISOString();
    await client.execute({ sql: "INSERT INTO api_requests (key, op, status, body, created_at) VALUES ('old', 'create', 200, '{}', ?)", args: [old] });
    await api.once("new", "create", api.focus);
    const keys = await client.execute("SELECT key FROM api_requests");
    expect(keys.rows.map((r) => r.key)).toEqual(["new"]);
  });
});

describe("errors", () => {
  it("a missing api_requests table says the database needs updating, and logs no task text", async () => {
    await client.execute("DROP TABLE api_requests");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await api.handle("create", () => api.once("k", "create", () => api.create({ title: "Secret plans" })));
    expect(result).toMatchObject({ status: 503, body: { error: { code: "unavailable" } } });
    expect(log.mock.calls.flat().join(" ")).not.toContain("Secret plans");
    log.mockRestore();
  });

  it("an id that isn't a whole number is invalid", () => {
    expect(() => api.parseTaskId("abc")).toThrow(api.ApiError);
    expect(api.parseTaskId("12")).toBe(12);
  });
});
