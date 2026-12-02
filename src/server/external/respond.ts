import { NextResponse, type NextRequest } from "next/server";
import { ApiError, checkAuth, handle, once, type ApiResponse } from "./tasks-api";

function json(response: ApiResponse) {
  return NextResponse.json(response.body, { status: response.status, headers: { "cache-control": "no-store" } });
}

/**
 * One tasks-API request: bearer auth, then the op, with writes run once per
 * Idempotency-Key. `op` names the change and its task, so a key reused for
 * another change is refused rather than answered with the wrong result.
 */
export async function respond(req: NextRequest, op: string, run: () => Promise<ApiResponse>, options: { write?: boolean } = {}) {
  const denied = checkAuth(req.headers.get("authorization"), process.env.IMPACT_TASKS_API_TOKEN);
  if (denied) return json(denied);
  return json(await handle(op, options.write ? () => once(req.headers.get("idempotency-key"), op, run) : run));
}

export async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError("invalid", "the request body must be JSON");
  }
}

export type IdParams = { params: Promise<{ id: string }> };
