import type { NextRequest } from "next/server";
import { create, find } from "@/server/external/tasks-api";
import { readJson, respond } from "@/server/external/respond";

export const dynamic = "force-dynamic";

/** Find open tasks by title: `?query=invoices&limit=5`. */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  return respond(req, "find", () => find(params.get("query"), params.get("limit")));
}

/** Create a task. Needs an Idempotency-Key header. */
export async function POST(req: NextRequest) {
  return respond(req, "create", async () => create(await readJson(req)), { write: true });
}
