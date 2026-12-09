"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Plus, X } from "lucide-react";
import { buildCategoryOptions } from "@/lib/constants";
import { createFocusTask } from "@/server/actions/tasks";
import type { Task } from "@/types";

const CATEGORY_OPTIONS = buildCategoryOptions();

type BoardTask = Pick<Task, "id" | "title">;

const short = (title: string) => (title.length > 24 ? `${title.slice(0, 24)}…` : title);

// Positions count across the whole board: top cards (#1 Now, then Up next), then This Week.
export function boardPositionOptions(topTasks: BoardTask[], tasks: BoardTask[]) {
  const top = topTasks.map((t, i) => ({
    value: i,
    label: `#${i + 1} ${i === 0 ? "Now" : "Up next"}, before “${short(t.title)}”`,
  }));
  const week = tasks.map((t, j) => ({
    value: topTasks.length + j,
    label: `#${topTasks.length + j + 1}, before “${short(t.title)}”`,
  }));
  const end = topTasks.length + tasks.length;
  week.push({ value: end, label: end === 0 ? "#1 Now" : `#${end + 1}, bottom of this week` });
  return { top, week, end };
}

export function QuickAddTask({ tasks, topTasks = [] }: { tasks: Task[]; topTasks?: BoardTask[] }) {
  const { top, week, end } = boardPositionOptions(topTasks, tasks);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(CATEGORY_OPTIONS[0]?.value ?? "admin");
  const [position, setPosition] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  // Default to the bottom; clamp in case the board shrank since a position was chosen
  const clampedPosition = Math.min(position ?? end, end);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function reset() {
    setTitle("");
    setPosition(null);
    setOpen(false);
  }

  function handleAdd() {
    const trimmed = title.trim();
    if (!trimmed || isPending) return;
    startTransition(async () => {
      await createFocusTask({
        title: trimmed,
        category,
        position: clampedPosition,
        existingIds: tasks.map((t) => t.id),
        topIds: topTasks.map((t) => t.id),
      });
      reset();
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2 rounded-md border border-dashed border-border/50 px-3 py-2 text-sm text-muted-foreground hover:border-border hover:text-foreground transition-colors"
      >
        <Plus className="h-3.5 w-3.5" />
        Add task
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border px-3 py-2">
      <input
        ref={inputRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Task title…"
        aria-label="Task title"
        disabled={isPending}
        className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1 text-sm outline-none focus:ring-1 focus:ring-ring"
        onKeyDown={(e) => {
          if (e.key === "Enter") handleAdd();
          if (e.key === "Escape") reset();
        }}
      />
      <select
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        disabled={isPending}
        className="rounded border border-border bg-background px-1.5 py-1 text-xs outline-none focus:ring-1 focus:ring-ring"
        title="Category"
        aria-label="Category"
      >
        {CATEGORY_OPTIONS.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      <select
        value={clampedPosition}
        onChange={(e) => setPosition(Number(e.target.value))}
        disabled={isPending}
        className="max-w-52 rounded border border-border bg-background px-1.5 py-1 text-xs outline-none focus:ring-1 focus:ring-ring"
        title="Position on the board"
        aria-label="Position on the board"
      >
        {top.length > 0 && (
          <optgroup label="Now and up next">
            {top.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </optgroup>
        )}
        <optgroup label="This week">
          {week.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </optgroup>
      </select>
      <Button size="sm" className="h-7 px-2 text-xs" onClick={handleAdd} disabled={isPending || !title.trim()}>
        Add
      </Button>
      <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={reset} disabled={isPending} aria-label="Cancel">
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}
