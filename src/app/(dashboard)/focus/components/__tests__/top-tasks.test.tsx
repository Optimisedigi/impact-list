import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Task } from "@/types";
import { TopTasks } from "../top-tasks";
import { FocusDndProvider } from "../focus-dnd-provider";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/server/actions/tasks", () => ({
  updateTaskField: vi.fn(),
  reorderFocusTasks: vi.fn(),
  dismissFromFocus: vi.fn(),
  setFocusPosition: vi.fn(),
}));
vi.mock("@/server/actions/time-entries", () => ({ quickLogHours: vi.fn() }));
vi.mock("@/components/timer/task-timer-context", () => ({
  useTaskTimer: () => ({
    finishTimer: vi.fn(),
    hasTimer: () => false,
    getAllocatedSeconds: () => 0,
    startTimer: vi.fn(),
    pauseTimer: vi.fn(),
    isRunning: () => false,
  }),
}));

function task(id: number, title: string, overrides: Partial<Task> = {}): Task {
  return {
    id,
    title,
    category: "client_delivery",
    status: "not_started",
    client: null,
    deadline: null,
    leverageScore: null,
    sequenceReason: null,
    toComplete: null,
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  } as Task;
}

describe("TopTasks", () => {
  it("labels the first card Now and groups the rest under Up next", () => {
    render(
      <FocusDndProvider>
        <TopTasks
          tasks={[
            task(1, "Profiterole Website"),
            task(2, "Send targets", { deadline: "2020-01-01" }),
            task(3, "Update CMS", { leverageScore: 3 }),
          ]}
        />
      </FocusDndProvider>,
    );

    const now = screen.getByRole("heading", { level: 2, name: "Now" }).closest("article")!;
    expect(within(now).getByText("Profiterole Website")).toBeInTheDocument();
    expect(within(now).getByRole("button", { name: /start/i })).toBeInTheDocument();

    const upNext = screen.getByRole("region", { name: /up next/i });
    expect(within(upNext).getByRole("heading", { name: "Up next 2" })).toBeInTheDocument();
    expect(within(upNext).getAllByRole("article")).toHaveLength(2);
    expect(within(upNext).getByText("Leverage 3/10")).toBeInTheDocument();
    expect(within(upNext).getByText(/1 Jan, \d+ days late/)).toHaveClass("hidden", "md:inline");
  });

  it("shows no Up next section with a single task", () => {
    render(
      <FocusDndProvider>
        <TopTasks tasks={[task(1, "Only task")]} />
      </FocusDndProvider>,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Now" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /up next/i })).not.toBeInTheDocument();
  });
});
