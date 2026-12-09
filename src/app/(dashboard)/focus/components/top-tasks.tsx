"use client";

import { useState, useOptimistic, useTransition, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { openNativePicker } from "@/components/ui/input";
import { DEFAULT_CATEGORIES } from "@/lib/constants";
import type { CategoryKey } from "@/lib/constants";
import type { Task } from "@/types";
import { X, Check, GripVertical, CalendarClock, FileText, Play, Pause, MoreHorizontal } from "lucide-react";
import { updateTaskField, reorderFocusTasks, dismissFromFocus, setFocusPosition } from "@/server/actions/tasks";
import { quickLogHours } from "@/server/actions/time-entries";
import { useTaskTimer } from "@/components/timer/task-timer-context";
import { formatDateShort, daysLeft, todayLocalISO } from "@/lib/time-utils";
import { lateLabel } from "@/lib/focus-utils";
import { LogHoursDialog } from "./log-hours-dialog";
import { RankReasonPopover } from "./rank-reason-popover";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useDroppable,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
} from "@dnd-kit/core";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SortableContext,
  useSortable,
  rectSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useFocusDnd } from "./focus-dnd-provider";

type CardVariant = "now" | "next";

function SortableTaskCard({ task, index, positionCount, onMovePosition, variant }: { task: Task; index: number; isOverdue?: boolean; positionCount?: number; onMovePosition?: (newIndex: number) => void; variant: CardVariant }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : undefined,
    zIndex: isDragging ? 10 : undefined,
  };

  return (
    <div ref={setNodeRef} style={style} className="min-w-0">
      <TaskCard task={task} index={index} dragListeners={listeners} dragAttributes={attributes} positionCount={positionCount} onMovePosition={onMovePosition} variant={variant} />
    </div>
  );
}

function TaskCard({ task, index, dragListeners, dragAttributes, positionCount, onMovePosition, variant = "next" }: { task: Task; index: number; isOverdue?: boolean; dragListeners?: DraggableSyntheticListeners; dragAttributes?: DraggableAttributes; positionCount?: number; onMovePosition?: (newIndex: number) => void; variant?: CardVariant }) {
  const isNow = variant === "now";
  const [isPending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [hoursInput, setHoursInput] = useState("");
  const [editingDeadline, setEditingDeadline] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const router = useRouter();
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A dblclick also fires two clicks, so hold navigation briefly to see if a
  // second click arrives — one click opens the task, two edits the title.
  function handleTitleClick(e: React.MouseEvent) {
    e.preventDefault();
    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      setEditingTitle(true);
      return;
    }
    clickTimerRef.current = setTimeout(() => {
      clickTimerRef.current = null;
      router.push(`/tasks?highlight=${task.id}`);
    }, 220);
  }
  const [optimisticTask, setOptimisticTask] = useOptimistic(
    task,
    (current: Task, update: Partial<Task>) => ({ ...current, ...update })
  );
  const submittedDeadlineRef = useRef(task.deadline ?? null);
  const cat = DEFAULT_CATEGORIES[task.category as CategoryKey];
  const { finishTimer, hasTimer, getAllocatedSeconds, startTimer, pauseTimer, isRunning } = useTaskTimer();

  function handleTitleChange(value: string) {
    setEditingTitle(false);
    const next = value.trim();
    if (!next || next === task.title) return;
    startTransition(async () => {
      setOptimisticTask({ title: next } as Partial<Task>);
      await updateTaskField(task.id, "title", next);
    });
  }

  function handleDeadlineChange(value: string) {
    setEditingDeadline(false);
    const newDeadline = value || null;
    if (newDeadline === submittedDeadlineRef.current) return;
    submittedDeadlineRef.current = newDeadline;
    startTransition(async () => {
      setOptimisticTask({ deadline: newDeadline } as Partial<Task>);
      await updateTaskField(task.id, "deadline", newDeadline);
    });
  }

  function startConfirm() {
    // Pre-fill with timer hours if available
    if (hasTimer(task.id)) {
      const secs = getAllocatedSeconds(task.id);
      const h = Math.round((secs / 3600) * 100) / 100;
      setHoursInput(h > 0 ? String(h) : "");
    } else {
      setHoursInput("");
    }
    setConfirming(true);
  }

  function handleDismiss() {
    startTransition(async () => {
      await dismissFromFocus(task.id);
    });
  }

  function handleMarkDone() {
    startTransition(async () => {
      // Finish any running/paused timer
      if (hasTimer(task.id)) {
        finishTimer(task.id);
      }
      // Log user-entered hours
      const hours = parseFloat(hoursInput);
      if (!isNaN(hours) && hours > 0) {
        await quickLogHours(task.id, hours, todayLocalISO());
      }
      await updateTaskField(task.id, "status", "done");
      setConfirming(false);
    });
  }

  const deadline = optimisticTask.deadline;
  const days = deadline ? daysLeft(deadline) : null;
  const isOverdueDeadline = days !== null && days < 0;
  const isUrgent = days !== null && days >= 0 && days <= 3;
  const toggleTimer = () => {
    if (isRunning(task.id)) {
      pauseTimer(task.id);
    } else {
      startTimer(task.id, task.title);
    }
  };

  const deadlineEl = editingDeadline ? (
    <span className="flex items-center gap-1">
      <CalendarClock className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
      <input
        type="date"
        autoFocus
        aria-label="Deadline"
        defaultValue={deadline ?? ""}
        className="text-xs cursor-pointer rounded border border-border bg-background px-1.5 py-0.5 outline-none focus:ring-1 focus:ring-ring"
        onClick={openNativePicker}
        onChange={(e) => handleDeadlineChange(e.target.value)}
        onBlur={(e) => handleDeadlineChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") { setEditingDeadline(false); }
        }}
      />
    </span>
  ) : (
    <button
      type="button"
      className={`flex items-center gap-1 whitespace-nowrap text-xs cursor-pointer hover:underline ${deadline ? isOverdueDeadline ? "font-semibold tabular-nums text-destructive" : isUrgent ? "text-orange-600 dark:text-orange-400" : "text-muted-foreground" : "text-muted-foreground md:opacity-0 md:group-hover:opacity-100 focus:opacity-100"}`}
      onClick={() => setEditingDeadline(true)}
      title={deadline ? "Click to edit deadline" : "Add due date"}
    >
      {deadline && isOverdueDeadline ? (
        <>
          <span className="hidden md:inline">{lateLabel(deadline)}</span>
          <span className="md:hidden">{Math.abs(days ?? 0)}d late</span>
        </>
      ) : deadline ? (
        <>
          <CalendarClock className="h-3 w-3" aria-hidden="true" />
          <span className={days !== null ? "hidden md:inline" : undefined}>{formatDateShort(deadline)}</span>
          {days !== null && (
            <span>
              <span className="hidden md:inline">, </span>
              {days === 0 ? "today" : `${days}d left`}
            </span>
          )}
        </>
      ) : (
        <>
          <CalendarClock className="h-3 w-3" aria-hidden="true" />
          <span>Add due date</span>
        </>
      )}
    </button>
  );

  const metaRow = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px]">
      {dragListeners && (
        <button
          type="button"
          aria-label="Drag to reorder"
          className="-ml-1 cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing"
          {...dragListeners}
          {...dragAttributes}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}
      {onMovePosition && positionCount ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="shrink-0 cursor-pointer rounded border border-border bg-transparent px-1.5 py-px text-xs font-medium text-muted-foreground tabular-nums outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              title="Set priority position"
            >
              #{index + 1}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-16">
            {Array.from({ length: positionCount }, (_, i) => (
              <DropdownMenuItem
                key={i + 1}
                onClick={() => onMovePosition(i)}
                className={`justify-center tabular-nums ${i === index ? "font-semibold text-foreground" : ""}`}
              >
                {i + 1}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <span className="shrink-0 rounded border border-border px-1.5 py-px text-xs font-medium text-muted-foreground tabular-nums" title="Focus priority">
          #{index + 1}
        </span>
      )}
      <RankReasonPopover task={optimisticTask} position={index + 1} isTop />
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-muted-foreground">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: cat.color }} aria-hidden="true" />
        {cat.label}
      </span>
      {task.category === "client_delivery" && task.client && (
        <span className="whitespace-nowrap font-medium text-foreground">{task.client}</span>
      )}
      {deadlineEl}
      {task.leverageScore && (
        <span className="whitespace-nowrap text-muted-foreground tabular-nums">Leverage {task.leverageScore}/10</span>
      )}
      <div className="ml-auto flex shrink-0 items-center">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="-mr-1 h-7 w-7 shrink-0 text-muted-foreground md:hidden"
              aria-label="Task actions"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={toggleTimer}>
              {isRunning(task.id) ? <Pause className="mr-2 h-4 w-4" /> : <Play className="mr-2 h-4 w-4" />}
              {isRunning(task.id) ? "Pause timer" : hasTimer(task.id) ? "Resume timer" : "Start timer"}
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={`/tasks/${task.id}`}>
                <FileText className="mr-2 h-4 w-4" />
                Notes
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
              <LogHoursDialog task={task} variant="button" className="h-7 w-full justify-start px-0" />
            </DropdownMenuItem>
            <DropdownMenuItem onClick={startConfirm}>
              <Check className="mr-2 h-4 w-4" />
              Mark as done
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleDismiss} disabled={isPending} className="text-destructive">
              <X className="mr-2 h-4 w-4" />
              Remove from focus
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="ghost"
          size="icon"
          className="hidden h-6 w-6 text-muted-foreground opacity-0 transition-opacity hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100 md:inline-flex"
          onClick={handleDismiss}
          disabled={isPending}
          aria-label="Remove from focus"
          title="Remove from focus"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );

  const titleEl = editingTitle ? (
    <input
      autoFocus
      aria-label="Task title"
      defaultValue={optimisticTask.title}
      onBlur={(e) => handleTitleChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setEditingTitle(false);
      }}
      className="w-full rounded border border-border bg-background px-1.5 py-0.5 text-base outline-none focus:ring-1 focus:ring-ring"
    />
  ) : (
    <Link
      href={`/tasks?highlight=${task.id}`}
      onClick={handleTitleClick}
      className="hover:underline"
      title="Double-click to rename"
    >
      {optimisticTask.title}
    </Link>
  );

  // AI sequencing note, cut to one line; the full text is in the tooltip.
  const reason = task.sequenceReason ? (
    <div className={isNow ? undefined : "hidden md:block"}>
      <p className="line-clamp-1 text-[12.5px] text-muted-foreground" title={task.sequenceReason}>
        {task.sequenceReason}
      </p>
    </div>
  ) : null;

  const confirmUI = (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-2">
        <label htmlFor={`done-hours-${task.id}`} className="text-xs text-muted-foreground whitespace-nowrap">Hours spent:</label>
        <input
          id={`done-hours-${task.id}`}
          type="number"
          step="0.25"
          min="0"
          value={hoursInput}
          onChange={(e) => setHoursInput(e.target.value)}
          placeholder="0"
          autoFocus
          className="w-16 rounded border border-border bg-background px-1.5 py-0.5 text-sm tabular-nums outline-none focus:ring-1 focus:ring-ring"
          onKeyDown={(e) => {
            if (e.key === "Enter") handleMarkDone();
            if (e.key === "Escape") setConfirming(false);
          }}
        />
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="default" className="h-6 px-2 text-xs" onClick={handleMarkDone} disabled={isPending}>
          Done
        </Button>
        <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setConfirming(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );

  if (isNow) {
    return (
      <motion.div key={task.id} animate={{ opacity: isPending ? 0.4 : 1 }}>
        <article
          className="group relative flex min-w-0 flex-col overflow-hidden rounded-lg border border-l-[3px] bg-card text-card-foreground md:flex-row"
          style={{ borderLeftColor: cat.color }}
        >
          <h2 className="flex shrink-0 items-center border-b border-border bg-primary/10 px-3 py-1 text-[13px] font-bold text-primary md:border-b-0 md:border-r md:px-5 md:py-0">
            Now
          </h2>
          <div className="min-w-0 flex-1 space-y-1 px-3 py-2.5 md:px-4 md:py-3">
            {metaRow}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <h3 className="min-w-0 break-words text-lg font-semibold leading-tight tracking-tight md:text-[19px]">{titleEl}</h3>
              {!confirming && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="sm"
                    variant={isRunning(task.id) ? "secondary" : "default"}
                    className="h-8"
                    onClick={toggleTimer}
                  >
                    {isRunning(task.id) ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                    {isRunning(task.id) ? "Pause" : hasTimer(task.id) ? "Resume" : "Start"}
                  </Button>
                  <Button size="sm" variant="outline" className="h-8" onClick={startConfirm}>
                    <Check className="h-3.5 w-3.5" />
                    Done
                  </Button>
                  <div className="hidden items-center gap-1.5 md:flex">
                    <Button variant="outline" size="icon" className="h-8 w-8 text-muted-foreground" asChild>
                      <Link href={`/tasks/${task.id}`} aria-label="Notes" title="Notes">
                        <FileText className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                    <LogHoursDialog task={task} variant="icon" className="h-8 w-8" />
                  </div>
                </div>
              )}
            </div>
            {reason}
            {confirming && confirmUI}
          </div>
        </article>
      </motion.div>
    );
  }

  return (
    <motion.div key={task.id} animate={{ opacity: isPending ? 0.4 : 1 }} className="h-full">
      <article
        className="group relative flex h-full min-w-0 flex-col gap-1 rounded-lg border border-l-[3px] bg-card px-3 py-2 text-card-foreground md:px-3.5"
        style={{ borderLeftColor: cat.color }}
      >
        {metaRow}
        <h3 className="break-words text-[15px] font-semibold leading-snug">{titleEl}</h3>
        {reason}
        {confirming ? confirmUI : (
          <div className={`${task.toComplete ? "flex" : "hidden md:flex"} items-center justify-between gap-2`}>
            {task.toComplete && (
              <p className="min-w-0 flex-1 truncate text-xs text-foreground/80">
                Next: {task.toComplete}
              </p>
            )}
            <div className="ml-auto hidden shrink-0 items-center gap-0.5 md:flex md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:focus-within:opacity-100">
              <Button
                variant="ghost"
                size="icon"
                className={`h-6 w-6 ${isRunning(task.id) ? "text-yellow-600 dark:text-yellow-500" : "text-muted-foreground hover:text-foreground"}`}
                onClick={toggleTimer}
                aria-label={isRunning(task.id) ? "Pause timer" : hasTimer(task.id) ? "Resume timer" : "Start timer"}
                title={isRunning(task.id) ? "Pause timer" : hasTimer(task.id) ? "Resume timer" : "Start timer"}
              >
                {isRunning(task.id) ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3 fill-current" />}
              </Button>
              <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-foreground" asChild>
                <Link href={`/tasks/${task.id}`} aria-label="Notes" title="Notes">
                  <FileText className="h-3 w-3" />
                </Link>
              </Button>
              <LogHoursDialog task={task} variant="icon" className="h-6 w-6" />
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-foreground"
                onClick={startConfirm}
                aria-label="Mark as done"
                title="Mark as done"
              >
                <Check className="h-3 w-3" />
              </Button>
            </div>
          </div>
        )}
      </article>
    </motion.div>
  );
}

export function TopTasks({ tasks, queueTaskIds = [] }: { tasks: Task[]; overdueIds?: Set<number>; queueTaskIds?: number[] }) {
  const [items, setItems] = useState(tasks);
  const [, startTransition] = useTransition();
  const { registerReorder, registerItems } = useFocusDnd();
  const { setNodeRef, isOver } = useDroppable({ id: "top-priority-drop" });
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    registerItems("top-priority", items.map((t) => t.id));
  }, [registerItems, items]);

  // Sync with server data when tasks change
  const tasksKey = tasks.map((t) => `${t.id}:${t.deadline ?? ""}:${t.updatedAt}`).join(",");
  const [prevTasksKey, setPrevTasksKey] = useState(tasksKey);
  if (tasksKey !== prevTasksKey) {
    setItems(tasks);
    setPrevTasksKey(tasksKey);
  }

  useEffect(() => {
    registerReorder("top-priority", (activeId: number, overId: number) => {
      const prev = itemsRef.current;
      const oldIndex = prev.findIndex((t) => t.id === activeId);
      const newIndex = prev.findIndex((t) => t.id === overId);
      if (oldIndex === -1 || newIndex === -1) return;
      const newItems = arrayMove(prev, oldIndex, newIndex);
      setItems(newItems);
      const ids = newItems.map((t) => t.id);
      startTransition(async () => {
        // Pin the cards as top slots so the new order survives a refetch
        await reorderFocusTasks(ids, ids);
      });
    });
  }, [registerReorder, startTransition]);

  // Numbering is global across the focus page: these cards hold slots 1..N and
  // the This Week queue continues after them, so a card can be sent into the
  // queue by picking a later number.
  const visibleIds = [...items.map((t) => t.id), ...queueTaskIds];

  function movePosition(taskId: number, globalIndex: number) {
    const oldIndex = items.findIndex((t) => t.id === taskId);
    if (oldIndex !== -1 && globalIndex < items.length) {
      setItems(arrayMove(items, oldIndex, globalIndex));
    }
    startTransition(async () => {
      await setFocusPosition(taskId, globalIndex, visibleIds, items.length);
    });
  }

  if (items.length === 0) {
    return (
      <div
        ref={setNodeRef}
        className={`flex h-40 items-center justify-center rounded-lg border border-dashed text-muted-foreground transition-colors ${isOver ? "border-primary bg-primary/5" : ""}`}
      >
        {isOver ? "Drop here to promote to Top Priority" : "No tasks to focus on. Add tasks with leverage scores."}
      </div>
    );
  }

  return (
    <div ref={setNodeRef} className={`rounded-lg transition-colors ${isOver ? "ring-2 ring-primary/50 bg-primary/5" : ""}`}>
      <SortableContext id="top-priority" items={items.map((t) => t.id)} strategy={rectSortingStrategy}>
        <div className="space-y-2.5">
          <SortableTaskCard task={items[0]} index={0} variant="now" positionCount={visibleIds.length} onMovePosition={(newIndex) => movePosition(items[0].id, newIndex)} />
          {items.length > 1 && (
            <section aria-labelledby="focus-up-next" className="space-y-2">
              <h2 id="focus-up-next" className="flex items-baseline gap-2 text-sm font-semibold">
                Up next <span className="text-[13px] font-medium text-muted-foreground tabular-nums">{items.length - 1}</span>
              </h2>
              <div className="grid gap-2.5 md:grid-cols-2">
                {items.slice(1).map((task, i) => (
                  <SortableTaskCard key={task.id} task={task} index={i + 1} variant="next" positionCount={visibleIds.length} onMovePosition={(newIndex) => movePosition(task.id, newIndex)} />
                ))}
              </div>
            </section>
          )}
        </div>
      </SortableContext>
    </div>
  );
}
