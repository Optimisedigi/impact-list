import { describe, it, expect } from "vitest";
import { describeChange, snapshotsEqual } from "../focus-history";

describe("snapshotsEqual", () => {
  it("ignores key order and undefined values", () => {
    expect(snapshotsEqual({ a: 1, b: "x" }, { b: "x", a: 1, c: undefined })).toBe(true);
    expect(snapshotsEqual({ targets: { admin: 20, sales: 80 } }, { targets: { sales: 80, admin: 20 } })).toBe(true);
  });

  it("spots a changed value", () => {
    expect(snapshotsEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(snapshotsEqual({ a: null }, { a: "" })).toBe(false);
  });

  it("treats missing snapshots as equal only to each other", () => {
    expect(snapshotsEqual(null, null)).toBe(true);
    expect(snapshotsEqual(null, { a: 1 })).toBe(false);
  });
});

describe("describeChange", () => {
  it("lists changed goal fields with readable values", () => {
    const lines = describeChange(
      "goal",
      { name: "Grow to 10 clients", description: null, timeframe: "90_day", isActive: false },
      { name: "Grow to 12 clients", description: "", timeframe: "180_day", isActive: true }
    );
    expect(lines).toEqual([
      { label: "Goal", before: "Grow to 10 clients", after: "Grow to 12 clients" },
      { label: "Timeframe", before: "90 days", after: "180 days" },
      { label: "Status", before: "Inactive", after: "Active" },
    ]);
  });

  it("labels the next phase timeframe", () => {
    const lines = describeChange("goal", { name: "A", timeframe: "180_day" }, { name: "A", timeframe: "next_phase" });
    expect(lines).toEqual([{ label: "Timeframe", before: "180 days", after: "Next phase" }]);
  });

  it("shows every filled field as new when there is no previous snapshot", () => {
    expect(describeChange("weekly_priorities", null, { weekStart: "2026-12-07", priorities: "Ship v2" })).toEqual([
      { label: "Priorities", before: null, after: "Ship v2" },
    ]);
  });

  it("returns nothing when business context is unchanged", () => {
    const snap = { businessName: "Acme", teamSize: "5" };
    expect(describeChange("business_context", snap, { ...snap })).toEqual([]);
  });

  it("shows target percentage moves with category labels", () => {
    const lines = describeChange(
      "category_targets",
      { targets: { client_growth: 30, admin: 20, team_management: 50 } },
      { targets: { client_growth: 40, admin: 20, systems_automation: 40 } },
      { client_growth: "Sales" }
    );
    expect(lines).toEqual([
      { label: "Sales", before: "30%", after: "40%" },
      { label: "systems_automation", before: null, after: "40%" },
      { label: "team_management", before: "50%", after: null },
    ]);
  });
});
