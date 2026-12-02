import type { NextRequest } from "next/server";
import { focus } from "@/server/external/tasks-api";
import { respond } from "@/server/external/respond";

export const dynamic = "force-dynamic";

/** The Focus board in order: Top Priority cards, then the numbered This Week queue. */
export async function GET(req: NextRequest) {
  return respond(req, "focus", () => focus());
}
