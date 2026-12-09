import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PhaseProgressRing } from "../phase-progress-ring";
import type { GrowthPhase } from "@/types";

const phase = (overrides: Partial<GrowthPhase>): GrowthPhase => ({
  id: 1,
  name: "Building Foundations & Automations",
  description: null,
  focusAreas: null,
  timeframe: "90_day",
  isActive: true,
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  ...overrides,
});

const tasks = [
  { status: "done", leverageScore: 8 },
  { status: "not_started", leverageScore: 9 },
];

describe("PhaseProgressRing next phase", () => {
  it("shows the next phase name, plan and focus areas", () => {
    render(
      <PhaseProgressRing
        phase={phase({})}
        nextPhase={phase({ id: 2, timeframe: "next_phase", name: "Scale to 6 clients", description: "Hire a delivery lead", focusAreas: "Outreach, hiring" })}
        tasks={tasks}
      />
    );
    const next = screen.getByRole("region", { name: "Next phase" });
    expect(within(next).getByText("Scale to 6 clients")).toBeInTheDocument();
    expect(within(next).getByText("Hire a delivery lead")).toBeInTheDocument();
    expect(within(next).getByText("Focus: Outreach, hiring")).toBeInTheDocument();
  });

  it("links to Settings when no next phase is set", () => {
    render(<PhaseProgressRing phase={phase({})} tasks={tasks} />);
    const next = screen.getByRole("region", { name: "Next phase" });
    expect(within(next).getByRole("link", { name: "Add it in Settings" })).toHaveAttribute("href", "/settings");
  });

  it("still shows the next phase when there is no 90-day goal", () => {
    render(<PhaseProgressRing phase={null} nextPhase={phase({ timeframe: "next_phase", name: "Scale to 6 clients" })} tasks={[]} />);
    expect(screen.getByText("No active 90-day goal set.")).toBeInTheDocument();
    expect(screen.getByText("Scale to 6 clients")).toBeInTheDocument();
  });
});
