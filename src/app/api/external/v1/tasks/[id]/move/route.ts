import type { NextRequest } from "next/server";
import { move, parseTaskId } from "@/server/external/tasks-api";
import { readJson, respond, type IdParams } from "@/server/external/respond";

export const dynamic = "force-dynamic";

/** Move on the Focus board: `{ position }`, 1 = the first Top Priority card. */
export async function POST(req: NextRequest, { params }: IdParams) {
  const { id } = await params;
  return respond(req, `move:${id}`, async () => move(parseTaskId(id), await readJson(req)), { write: true });
}
