import { describe, expect, it } from "vitest";
import { boardPositionOptions } from "../quick-add-task";

describe("boardPositionOptions", () => {
  it("numbers the whole board: Now, Up next, then This Week and the bottom", () => {
    const { top, week, end } = boardPositionOptions(
      [{ id: 1, title: "Profiterole Website" }, { id: 2, title: "Send targets" }],
      [{ id: 3, title: "Week A" }]
    );
    expect(top.map((o) => [o.value, o.label])).toEqual([
      [0, "#1 Now, before “Profiterole Website”"],
      [1, "#2 Up next, before “Send targets”"],
    ]);
    expect(week.map((o) => [o.value, o.label])).toEqual([
      [2, "#3, before “Week A”"],
      [3, "#4, bottom of this week"],
    ]);
    expect(end).toBe(3);
  });

  it("offers #1 Now on an empty board", () => {
    const { top, week } = boardPositionOptions([], []);
    expect(top).toEqual([]);
    expect(week).toEqual([{ value: 0, label: "#1 Now" }]);
  });
});
