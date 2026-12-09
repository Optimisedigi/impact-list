import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/actions/timeline", () => ({ setTimelineVisibility: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { endedLabel } from "../timeline-chart";

describe("endedLabel", () => {
  it("names the end date and how many weeks ago it was", () => {
    expect(endedLabel(new Date(2026, 8, 11), new Date(2026, 11, 9))).toBe("Ended 11 Sep, 12 weeks ago");
  });

  it("falls back to days inside the first week", () => {
    expect(endedLabel(new Date(2026, 11, 6), new Date(2026, 11, 9))).toBe("Ended 6 Dec, 3 days ago");
  });
});
