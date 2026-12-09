import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageHeader } from "../page-header";

describe("PageHeader", () => {
  it("renders the title as the page heading with context and actions", () => {
    render(
      <PageHeader
        title="Tasks"
        description="54 open, 7 in progress"
        actions={<button type="button">Add task</button>}
        filters={<input aria-label="Search" />}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Tasks" })).toBeInTheDocument();
    expect(screen.getByText("54 open, 7 in progress")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add task" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Search" })).toBeInTheDocument();
  });

  it("puts everything on one row when compact and skips empty slots", () => {
    const { container } = render(<PageHeader compact title="Focus" />);
    const header = container.querySelector("header");
    expect(header?.className).toContain("items-baseline");
    expect(header?.querySelector("p")).toBeNull();
  });
});
