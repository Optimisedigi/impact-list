import type { NextRequest } from "next/server";
import { get, parseTaskId, update } from "@/server/external/tasks-api";
import { readJson, respond, type IdParams } from "@/server/external/respond";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: IdParams) {
  const { id } = await params;
  return respond(req, "get", async () => get(parseTaskId(id)));
}

/** Change fields: `{ expectedUpdatedAt, fields }`. A stale `expectedUpdatedAt` is 409. */
export async function PATCH(req: NextRequest, { params }: IdParams) {
  const { id } = await params;
  return respond(req, `update:${id}`, async () => update(parseTaskId(id), await readJson(req)), { write: true });
}
