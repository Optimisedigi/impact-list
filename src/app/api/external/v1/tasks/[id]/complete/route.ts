import type { NextRequest } from "next/server";
import { complete, parseTaskId } from "@/server/external/tasks-api";
import { readJson, respond, type IdParams } from "@/server/external/respond";

export const dynamic = "force-dynamic";

/** Mark done: `{ expectedUpdatedAt }`. A stale `expectedUpdatedAt` is 409. */
export async function POST(req: NextRequest, { params }: IdParams) {
  const { id } = await params;
  return respond(req, `complete:${id}`, async () => complete(parseTaskId(id), await readJson(req)), { write: true });
}
