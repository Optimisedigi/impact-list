import type { NextRequest } from "next/server";
import { setFocus, parseTaskId } from "@/server/external/tasks-api";
import { readJson, respond, type IdParams } from "@/server/external/respond";

export const dynamic = "force-dynamic";

/** Put on or take off the Focus board: `{ slot: "top" | "this_week" | "off" }`. */
export async function POST(req: NextRequest, { params }: IdParams) {
  const { id } = await params;
  return respond(req, `focus:${id}`, async () => setFocus(parseTaskId(id), await readJson(req)), { write: true });
}
