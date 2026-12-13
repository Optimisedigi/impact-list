"use client";

import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  describeChange,
  FOCUS_KIND_LABELS,
  type ChangeLine,
  type FocusAction,
  type FocusKind,
} from "@/lib/focus-history";
import type { FocusHistoryEntry, FocusHistoryPage } from "@/server/actions/focus-history";

const FILTERS: { value: FocusKind | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "goal", label: "Goals" },
  { value: "weekly_priorities", label: "Weekly" },
  { value: "business_context", label: "Business" },
  { value: "category_targets", label: "Targets" },
  { value: "business_phase", label: "Phases" },
];

const ACTION_LABELS: Record<FocusAction, string> = {
  created: "Added",
  updated: "Changed",
  activated: "Made active",
  deactivated: "Made inactive",
  deleted: "Deleted",
  baseline: "Starting point",
};

function formatDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatWeek(weekStart: string) {
  const date = new Date(`${weekStart}T00:00:00`);
  if (Number.isNaN(date.getTime())) return weekStart;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function entryTitle(entry: FocusHistoryEntry) {
  switch (entry.kind) {
    case "goal":
      return String(entry.snapshot.name ?? "Goal");
    case "weekly_priorities":
      return `Week of ${formatWeek(entry.entityKey)}`;
    case "business_phase":
      return String(entry.snapshot.name ?? "Business phase");
    case "category_targets":
      // Older entries use "current"; newer ones are keyed by business phase id.
      return /^\d+$/.test(entry.entityKey) ? `Category targets (phase ${entry.entityKey})` : FOCUS_KIND_LABELS[entry.kind];
    default:
      return FOCUS_KIND_LABELS[entry.kind];
  }
}

function isLong(value: string | null) {
  return !!value && (value.length > 60 || value.includes("\n"));
}

function ChangeRow({ line }: { line: ChangeLine }) {
  const empty = <span className="italic text-muted-foreground">empty</span>;
  if (line.before === null && isLong(line.after)) {
    return (
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">{line.label}</p>
        <p className="whitespace-pre-wrap break-words text-sm">{line.after}</p>
      </div>
    );
  }
  if (isLong(line.before) || isLong(line.after)) {
    return (
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">{line.label}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-md border border-border bg-muted/40 p-2">
            <p className="mb-1 text-xs text-muted-foreground">Before</p>
            <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{line.before ?? empty}</p>
          </div>
          <div className="rounded-md border border-border p-2">
            <p className="mb-1 text-xs text-muted-foreground">After</p>
            <p className="whitespace-pre-wrap break-words text-sm">{line.after ?? empty}</p>
          </div>
        </div>
      </div>
    );
  }
  return (
    <p className="text-sm break-words">
      <span className="font-medium">{line.label}:</span>{" "}
      {line.before !== null && (
        <>
          <span className="text-muted-foreground line-through">{line.before}</span>
          {/* ui-design: keep arrow-link — a before → after value diff, not a link label */}
          <span aria-hidden="true" className="px-1 text-muted-foreground">→</span>
          <span className="sr-only"> changed to </span>
        </>
      )}
      {line.after ?? empty}
    </p>
  );
}

function Entry({ entry, categoryLabels }: { entry: FocusHistoryEntry; categoryLabels: Record<string, string> }) {
  // Starting points and deletions show the state itself; other entries show what moved.
  const showState = entry.action === "baseline" || entry.action === "deleted";
  const lines = showState
    ? describeChange(entry.kind, null, entry.snapshot, categoryLabels).map((l) => ({ ...l, before: null }))
    : describeChange(entry.kind, entry.previous, entry.snapshot, categoryLabels);

  return (
    <li className="relative border-l border-border pb-6 pl-5 last:pb-0">
      <span aria-hidden="true" className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full border border-border bg-background" />
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <time dateTime={entry.changedAt} className="text-xs text-muted-foreground">
          {formatDate(entry.changedAt)}
        </time>
        <Badge variant="outline">{FOCUS_KIND_LABELS[entry.kind]}</Badge>
        <Badge variant={entry.action === "deleted" ? "destructive" : "secondary"}>{ACTION_LABELS[entry.action]}</Badge>
      </div>
      <h2 className="mt-1.5 font-medium break-words">{entryTitle(entry)}</h2>
      {lines.length > 0 ? (
        <div className={cn("mt-2 space-y-2", entry.action === "deleted" && "opacity-70")}>
          {lines.map((line) => (
            <ChangeRow key={line.label} line={line} />
          ))}
        </div>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">No field changes.</p>
      )}
    </li>
  );
}

export function HistoryTimeline({
  initial,
  categoryLabels,
  load,
}: {
  initial: FocusHistoryPage;
  categoryLabels: Record<string, string>;
  load: (kind: string | null, before: string | null) => Promise<FocusHistoryPage>;
}) {
  const [filter, setFilter] = useState<FocusKind | null>(null);
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(kind: FocusKind | null, before: string | null) {
    setError(null);
    startTransition(async () => {
      try {
        const next = await load(kind, before);
        setData((current) => (before ? { ...next, entries: [...current.entries, ...next.entries] } : next));
      } catch {
        setError("Couldn't load history. Try again.");
      }
    });
  }

  if (data.needsMigration) {
    return (
      <div role="status" className="rounded-lg border border-border p-4 text-sm">
        <p className="font-medium">The database needs updating</p>
        <p className="mt-1 text-muted-foreground">
          The focus history table doesn&apos;t exist yet. Your edits still save normally; history starts once the
          table is created (see <code>drizzle/0006_add_focus_history.sql</code>).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div role="group" aria-label="Filter history" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f.label}
            type="button"
            size="sm"
            variant={filter === f.value ? "default" : "outline"}
            className="rounded-full"
            aria-pressed={filter === f.value}
            disabled={isPending}
            onClick={() => {
              if (filter === f.value) return;
              setFilter(f.value);
              run(f.value, null);
            }}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {data.entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {isPending
            ? "Loading…"
            : "No history yet. Changes to goals, weekly priorities, business context and targets will show up here."}
        </p>
      ) : (
        <ol className={cn("ml-1.5", isPending && "opacity-60")} aria-busy={isPending}>
          {data.entries.map((entry) => (
            <Entry key={entry.id} entry={entry} categoryLabels={categoryLabels} />
          ))}
        </ol>
      )}

      {data.nextCursor && (
        <Button type="button" variant="outline" disabled={isPending} onClick={() => run(filter, data.nextCursor)}>
          {isPending ? "Loading…" : "Load more"}
        </Button>
      )}
    </div>
  );
}
