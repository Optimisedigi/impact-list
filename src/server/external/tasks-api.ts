import { createHash, timingSafeEqual } from "node:crypto";
import { and, asc, eq, like, lt, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { apiRequests, tasks } from "@/db/schema";
import { getThisWeekTasks, getTopTasksByLeverage } from "@/server/queries/analytics";
import { createTask, dismissFromFocus, sendToFocus, setFocusPosition } from "@/server/actions/tasks";
import type { Task } from "@/types";

// The tasks API Astro's voice calls use (`/api/external/v1/tasks`). Shapes match
// astro-voice's `packages/protocol/src/impactTasks.ts`; change both together.

export type ApiErrorCode = "not_found" | "invalid" | "conflict" | "unauthorized" | "unavailable";
export type ApiResponse = { status: number; body: unknown };

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  invalid: 400,
  unauthorized: 401,
  not_found: 404,
  conflict: 409,
  unavailable: 503,
};

export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const TOP_SLOTS = 3;
const DEFAULT_CATEGORY = "client_delivery";
const IDEMPOTENCY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** A claimed key whose first attempt has not answered within this is taken to have died. */
const PENDING_STALE_MS = 2 * 60 * 1000;
const STILL_RUNNING = "That change is still going through. Check again in a moment.";

export function errorResponse(code: ApiErrorCode, message: string): ApiResponse {
  return { status: STATUS_BY_CODE[code], body: { error: { code, message } } };
}

/** Bearer check in constant time; null when the request may proceed. */
export function checkAuth(header: string | null, expected: string | undefined): ApiResponse | null {
  if (!expected) {
    return { status: 500, body: { error: { code: "unavailable", message: "IMPACT_TASKS_API_TOKEN is not configured on the server" } } };
  }
  if (!header?.startsWith("Bearer ")) return errorResponse("unauthorized", "Missing or malformed Authorization header");
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!timingSafeEqual(digest(header.slice("Bearer ".length).trim()), digest(expected))) {
    return errorResponse("unauthorized", "Invalid token");
  }
  return null;
}

// ── Shapes ────────────────────────────────────────────────────────────────

const ToComplete = z.enum(["today", "next_2_days", "this_week"]);
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be a date like 2026-12-01");
const Text = (max: number) => z.string().trim().min(1).max(max);
const Priority = z.number().int().min(1).max(10);

const FieldsSchema = z
  .object({
    title: Text(200),
    description: z.string().max(4000).nullable(),
    notes: z.string().max(8000).nullable(),
    category: Text(80),
    deadline: IsoDate.nullable(),
    estimatedHours: z.number().positive().max(1000).nullable(),
    client: z.string().max(120).nullable(),
    toComplete: ToComplete.nullable(),
    status: z.enum(["not_started", "in_progress"]),
    priorityScore: Priority.nullable(),
  })
  .partial()
  .strict()
  .refine((fields) => Object.keys(fields).length > 0, "nothing to change");

const CreateSchema = z
  .object({
    title: Text(200),
    category: Text(80).optional(),
    deadline: IsoDate.optional(),
    estimatedHours: z.number().positive().max(1000).optional(),
    client: z.string().max(120).optional(),
    description: z.string().max(4000).optional(),
    toComplete: ToComplete.optional(),
    priorityScore: Priority.optional(),
  })
  .strict();

const UpdateSchema = z.object({ expectedUpdatedAt: z.string().min(1), fields: FieldsSchema }).strict();
const CompleteSchema = z.object({ expectedUpdatedAt: z.string().min(1) }).strict();
const MoveSchema = z.object({ position: z.number().int().positive() }).strict();
const FocusSchema = z.object({ slot: z.enum(["top", "this_week", "off"]) }).strict();

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? `${issue.path.join(".")}: ` : "";
    throw new ApiError("invalid", `${where}${issue?.message ?? "invalid request"}`);
  }
  return parsed.data;
}

export function parseTaskId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError("invalid", "task id must be a positive whole number");
  return id;
}

type Board = { top: Task[]; queue: Task[]; positions: Map<number, number> };

/** The Focus board exactly as `focus/page.tsx` draws it: top cards, then the numbered queue. */
async function readBoard(): Promise<Board> {
  const [top, week] = await Promise.all([getTopTasksByLeverage(TOP_SLOTS), getThisWeekTasks()]);
  const topIds = new Set(top.map((t) => t.id));
  const queue = week.filter((t) => !topIds.has(t.id) && !t.unnumberedInFocus);
  const positions = new Map<number, number>();
  [...top, ...queue].forEach((t, i) => positions.set(t.id, i + 1));
  return { top, queue, positions };
}

function summary(task: Task, board: Board) {
  const toComplete = ToComplete.safeParse(task.toComplete);
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    category: task.category,
    toComplete: toComplete.success ? toComplete.data : null,
    deadline: task.deadline ?? null,
    position: board.positions.get(task.id) ?? null,
    updatedAt: task.updatedAt,
    priorityScore: task.priorityScore ?? null,
  };
}

function detail(task: Task, board: Board) {
  return {
    ...summary(task, board),
    description: task.description ?? null,
    notes: task.notes ?? null,
    client: task.client ?? null,
    estimatedHours: task.estimatedHours ?? null,
    actualHours: task.actualHours ?? null,
    leverageScore: task.leverageScore ?? null,
  };
}

const focusBody = (board: Board) => ({
  top: board.top.map((t) => summary(t, board)),
  thisWeek: board.queue.map((t) => summary(t, board)),
});

async function loadTask(id: number): Promise<Task> {
  const [task] = await db.select().from(tasks).where(eq(tasks.id, id));
  if (!task) throw new ApiError("not_found", `No task ${id}`);
  return task;
}

async function loadOpenTask(id: number): Promise<Task> {
  const task = await loadTask(id);
  if (task.status === "done") throw new ApiError("invalid", `"${task.title}" is already done`);
  return task;
}

/** A guarded write matched nothing: the task is gone, or it changed since it was read. */
async function staleOrMissing(id: number): Promise<never> {
  const task = await loadTask(id);
  throw new ApiError("conflict", `"${task.title}" changed since you asked`);
}

function revalidate(id: number) {
  revalidatePath("/tasks");
  revalidatePath("/focus");
  revalidatePath(`/tasks/${id}`);
}

// ── Reads ─────────────────────────────────────────────────────────────────

export async function focus(): Promise<ApiResponse> {
  return { status: 200, body: focusBody(await readBoard()) };
}

export async function find(query: string | null, limitRaw: string | null): Promise<ApiResponse> {
  const text = parse(Text(200), query ?? "");
  const limit = limitRaw === null ? 5 : parse(z.number().int().min(1).max(20), Number(limitRaw));
  // `like` here has no ESCAPE clause, so % and _ in the spoken text match loosely; harmless for a title search.
  const [rows, board] = await Promise.all([
    db
      .select()
      .from(tasks)
      .where(and(ne(tasks.status, "done"), like(tasks.title, `%${text}%`)))
      .orderBy(asc(tasks.sortOrder), asc(tasks.id))
      .limit(50),
    readBoard(),
  ]);
  // An exact title first, then tasks on the board in board order, then the rest.
  const rank = (t: Task) => (t.title.toLowerCase() === text.toLowerCase() ? 0 : 1e6) + (board.positions.get(t.id) ?? 1e5);
  const ranked = [...rows].sort((a, b) => rank(a) - rank(b)).slice(0, limit);
  return { status: 200, body: { tasks: ranked.map((t) => summary(t, board)) } };
}

export async function get(id: number): Promise<ApiResponse> {
  const [task, board] = await Promise.all([loadTask(id), readBoard()]);
  return { status: 200, body: { task: detail(task, board) } };
}

// ── Writes ────────────────────────────────────────────────────────────────

export async function create(raw: unknown): Promise<ApiResponse> {
  const input = parse(CreateSchema, raw);
  const task = await createTask({
    title: input.title,
    category: input.category ?? DEFAULT_CATEGORY,
    status: "not_started",
    deadline: input.deadline ?? null,
    estimatedHours: input.estimatedHours ?? null,
    client: input.client ?? null,
    description: input.description ?? null,
    toComplete: input.toComplete ?? null,
    priorityScore: input.priorityScore ?? null,
  });
  return { status: 201, body: { task: detail(task, await readBoard()) } };
}

export async function update(id: number, raw: unknown): Promise<ApiResponse> {
  const { expectedUpdatedAt, fields } = parse(UpdateSchema, raw);
  await loadOpenTask(id);
  const [row] = await db
    .update(tasks)
    .set({ ...fields, updatedAt: new Date().toISOString(), ...(fields.status ? { completedAt: null } : {}) })
    // Checked in the same statement as the write: a desk edit in between is a conflict, never overwritten.
    .where(and(eq(tasks.id, id), eq(tasks.updatedAt, expectedUpdatedAt)))
    .returning();
  if (!row) return staleOrMissing(id);
  revalidate(id);
  return { status: 200, body: { task: detail(row, await readBoard()) } };
}

export async function complete(id: number, raw: unknown): Promise<ApiResponse> {
  const { expectedUpdatedAt } = parse(CompleteSchema, raw);
  await loadOpenTask(id);
  const now = new Date().toISOString();
  const [row] = await db
    .update(tasks)
    .set({ status: "done", completedAt: now, updatedAt: now })
    .where(and(eq(tasks.id, id), eq(tasks.updatedAt, expectedUpdatedAt)))
    .returning();
  if (!row) return staleOrMissing(id);
  // Same as marking it done on the website (`updateTaskField`): the next instance appears straight away.
  if (row.recurringTaskId) {
    const { regenerateRecurringTask } = await import("@/server/actions/recurring-tasks");
    await regenerateRecurringTask(row.recurringTaskId);
  }
  revalidate(id);
  revalidatePath("/analytics");
  return { status: 200, body: { task: detail(row, await readBoard()) } };
}

export async function move(id: number, raw: unknown): Promise<ApiResponse> {
  const { position } = parse(MoveSchema, raw);
  await loadOpenTask(id);
  const board = await readBoard();
  const visibleIds = [...board.top, ...board.queue].map((t) => t.id);
  await setFocusPosition(id, position - 1, visibleIds, board.top.length);
  return { status: 200, body: { focus: focusBody(await readBoard()) } };
}

export async function setFocus(id: number, raw: unknown): Promise<ApiResponse> {
  const { slot } = parse(FocusSchema, raw);
  await loadOpenTask(id);
  if (slot === "off") {
    await dismissFromFocus(id);
  } else if (slot === "this_week") {
    await sendToFocus(id, "this_week");
  } else {
    await sendToFocus(id, "today");
    // Into the last top card, so the user's first picks keep their places.
    const board = await readBoard();
    const visibleIds = [...board.top, ...board.queue].map((t) => t.id);
    const target = Math.min(board.top.filter((t) => t.id !== id).length, TOP_SLOTS - 1);
    await setFocusPosition(id, target, visibleIds, board.top.length);
  }
  return { status: 200, body: { focus: focusBody(await readBoard()) } };
}

// ── Idempotency and error handling ────────────────────────────────────────

/**
 * Runs a write once per Idempotency-Key. A repeated key answers the stored
 * response; a key whose first attempt is still running is a conflict rather
 * than a second run. Only successes are stored: a refused write changed nothing.
 */
export async function once(key: string | null, op: string, run: () => Promise<ApiResponse>): Promise<ApiResponse> {
  if (!key) return errorResponse("invalid", "Idempotency-Key header is required");
  if (key.length > 200) return errorResponse("invalid", "Idempotency-Key is too long");
  const now = Date.now();
  const claimed = await db
    .insert(apiRequests)
    .values({ key, op, status: 0, createdAt: new Date(now).toISOString() })
    .onConflictDoNothing()
    .returning({ key: apiRequests.key });
  if (claimed.length === 0) {
    const [existing] = await db.select().from(apiRequests).where(eq(apiRequests.key, key));
    if (!existing) return errorResponse("conflict", STILL_RUNNING);
    if (existing.op !== op) return errorResponse("invalid", "Idempotency-Key was already used for a different change");
    if (existing.status !== 0 && existing.body !== null) return { status: existing.status, body: JSON.parse(existing.body) as unknown };
    if (now - Date.parse(existing.createdAt) < PENDING_STALE_MS) return errorResponse("conflict", STILL_RUNNING);
    // The first attempt died without answering; take the key over.
    await db.update(apiRequests).set({ createdAt: new Date(now).toISOString() }).where(eq(apiRequests.key, key));
  }
  let response: ApiResponse;
  try {
    response = await run();
  } catch (error) {
    await db.delete(apiRequests).where(eq(apiRequests.key, key));
    throw error;
  }
  if (response.status >= 200 && response.status < 300) {
    await db
      .update(apiRequests)
      .set({ status: response.status, body: JSON.stringify(response.body) })
      .where(eq(apiRequests.key, key));
  } else {
    await db.delete(apiRequests).where(eq(apiRequests.key, key));
  }
  await db.delete(apiRequests).where(lt(apiRequests.createdAt, new Date(now - IDEMPOTENCY_TTL_MS).toISOString()));
  return response;
}

/** Turns a thrown error into the API's error body. Logs the op and the reason, never task text. */
export async function handle(op: string, run: () => Promise<ApiResponse>): Promise<ApiResponse> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiError) return errorResponse(error.code, error.message);
    const message = error instanceof Error ? error.message : String(error);
    if (/no such table: api_requests/i.test(message)) {
      console.error(`[tasks-api] ${op}: api_requests table missing (run: npx drizzle-kit push --config drizzle.turso.config.ts)`);
      return errorResponse("unavailable", "impact-list's database needs updating before it can take changes.");
    }
    console.error(`[tasks-api] ${op} failed: ${error instanceof Error ? error.name : "error"}`);
    return errorResponse("unavailable", "impact-list couldn't do that right now.");
  }
}
