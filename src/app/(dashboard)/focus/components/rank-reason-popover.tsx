"use client";

import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { rankReason } from "@/lib/focus-rank";
import { daysLeft, formatDateShort } from "@/lib/time-utils";
import type { Task } from "@/types";

export function RankReasonPopover({
  task,
  position,
  isTop,
  className = "",
}: {
  task: Pick<Task, "toComplete" | "deadline" | "starredAt" | "leverageScore" | "priorityScore" | "sequenceReason">;
  position?: number;
  isTop: boolean;
  className?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`shrink-0 rounded p-0.5 text-muted-foreground/70 outline-none hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring ${className}`}
          title={position ? `Why #${position}?` : "Why is this here?"}
          aria-label={position ? `Why is this task #${position}?` : "Why is this task on Focus?"}
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-2 p-3 text-xs">
        <RankReasonDetails task={task} position={position} isTop={isTop} />
      </PopoverContent>
    </Popover>
  );
}

function RankReasonDetails({
  task,
  position,
  isTop,
}: {
  task: Pick<Task, "toComplete" | "deadline" | "starredAt" | "leverageScore" | "priorityScore" | "sequenceReason">;
  position?: number;
  isTop: boolean;
}) {
  const { label } = rankReason(task, { isTop });
  const days = daysLeft(task.deadline);
  return (
    <>
      <p className="text-sm font-medium">{position ? `Why #${position}?` : "Why is this here?"}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">Placed by</dt>
        <dd className="font-medium">{label}</dd>
        <dt className="text-muted-foreground">Leverage</dt>
        <dd className="tabular-nums">{task.leverageScore ?? "—"}</dd>
        <dt className="text-muted-foreground">Priority</dt>
        <dd className="tabular-nums">{task.priorityScore ?? "—"}</dd>
        <dt className="text-muted-foreground">Deadline</dt>
        <dd className={days !== null && days < 0 ? "text-red-400" : days !== null && days <= 3 ? "text-orange-400" : undefined}>
          {task.deadline && days !== null
            ? `${formatDateShort(task.deadline)} (${days < 0 ? `${Math.abs(days)}d overdue` : `${days}d left`})`
            : "None"}
        </dd>
      </dl>
      {task.sequenceReason && (
        <p className="border-t border-border/50 pt-2 italic text-muted-foreground">{task.sequenceReason}</p>
      )}
    </>
  );
}
