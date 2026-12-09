"use client";

import { useState, useOptimistic, useTransition, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { openNativePicker } from "@/components/ui/input";
import { DEFAULT_CATEGORIES } from "@/lib/constants";
import type { CategoryKey } from "@/lib/constants";
import type { Task } from "@/types";
import { formatDateShort, todayLocalISO } from "@/lib/time-utils";
import { daysLate, lateLabel } from "@/lib/focus-utils";
import { Repeat, X, Check, GripVertical, ArrowUpToLine, FileText, Play, Pause, MoreHorizontal, CalendarClock, ListOrdered, Hash } from "lucide-react";
import { updateTaskField, dismissFromFocus, reorderFocusTasks, promoteToTopPriority, setFocusPosition, removeFocusNumber, restoreFocusNumber } from "@/server/actions/tasks";
import { quickLogHours } from "@/server/actions/time-entries";
import { useTaskTimer } from "@/components/timer/task-timer-context";
import { LogHoursDialog } from "./log-hours-dialog";
import { QuickAddTask } from "./quick-add-task";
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
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useFocusDnd } from "./focus-dnd-provider";

function SortableQueueItem({ task, isOverdue, position, positionCount, onMovePosition, onRemoveNumber, onMoveUp }: { task: Task; isOverdue?: boolean; position: number; positionCount: number; onMovePosition: (taskId: number, newIndex: number) => void; onRemoveNumber?: () => void; onMoveUp?: () => void }) {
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
    <div ref={setNodeRef} style={style}>
      <QueueItem task={task} isOverdue={isOverdue} dragListeners={listeners} dragAttributes={attributes} position={position} positionCount={positionCount} onMovePosition={(newIndex) => onMovePosition(task.id, newIndex)} onRemoveNumber={onRemoveNumber} onMoveUp={onMoveUp} />
    </div>
  );
}

function PositionMenuItems({ position, positionCount, onMovePosition, onRemoveNumber }: { position: number; positionCount: number; onMovePosition: (newIndex: number) => void; onRemoveNumber?: () => void }) {
  return (
    <>
      {Array.from({ length: positionCount }, (_, i) => (
        <DropdownMenuItem
          key={i + 1}
          onClick={() => onMovePosition(i)}
          className={`justify-center tabular-nums ${i + 1 === position ? "font-semibold text-foreground" : ""}`}
        >
          {i + 1}
        </DropdownMenuItem>
      ))}
      {onRemoveNumber && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onRemoveNumber} className="justify-center text-xs text-muted-foreground">
            Remove number
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}

function QueueItem({ task, dragListeners, dragAttributes, position, positionCount, onMovePosition, onRemoveNumber, onRestoreNumber, onMoveUp }: { task: Task; isOverdue?: boolean; dragListeners?: DraggableSyntheticListeners; dragAttributes?: DraggableAttributes; position?: number; positionCount?: number; onMovePosition?: (newIndex: number) => void; onRemoveNumber?: () => void; onRestoreNumber?: () => void; onMoveUp?: () => void }) {
  const [isPending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [hoursInput, setHoursInput] = useState("");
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
  const [editingDeadline, setEditingDeadline] = useState(false);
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
      if (hasTimer(task.id)) {
        finishTimer(task.id);
      }
      const hours = parseFloat(hoursInput);
      if (!isNaN(hours) && hours > 0) {
        await quickLogHours(task.id, hours, todayLocalISO());
      }
      await updateTaskField(task.id, "status", "done");
      setConfirming(false);
    });
  }

  if (confirming) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/50 px-2 py-1.5 md:px-3 md:py-2">
        <span className="text-sm break-words min-w-0 flex-1">{task.title}</span>
        <div className="flex items-center gap-2 shrink-0">
          <label className="text-xs text-muted-foreground whitespace-nowrap">Hours:</label>
          <input
            type="number"
            step="0.25"
            min="0"
            value={hoursInput}
            onChange={(e) => setHoursInput(e.target.value)}
            placeholder="0"
            autoFocus
            className="w-14 rounded border border-border bg-background px-1.5 py-0.5 text-sm tabular-nums outline-none focus:ring-1 focus:ring-ring"
            onKeyDown={(e) => {
              if (e.key === "Enter") handleMarkDone();
              if (e.key === "Escape") setConfirming(false);
            }}
          />
          <Button size="sm" variant="default" className="h-6 px-2 text-xs" onClick={handleMarkDone} disabled={isPending}>
            Done
          </Button>
          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  const late = lateLabel(optimisticTask.deadline);

  return (
    <div
      className={`relative flex flex-nowrap items-center gap-y-1 px-0.5 py-1 md:flex-wrap group ${isPending ? "opacity-40" : ""}`}
    >
      <div className="flex items-start gap-2 min-w-0 flex-1">
        {position !== undefined && onMovePosition && positionCount ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="hidden md:block shrink-0 cursor-pointer rounded border border-border/50 bg-transparent px-1.5 py-0.5 text-xs font-medium text-muted-foreground tabular-nums outline-none hover:text-foreground hover:border-border focus:ring-1 focus:ring-ring -ml-1 mt-0.5"
                title="Set priority position"
              >
                #{position}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-16">
              <PositionMenuItems position={position} positionCount={positionCount} onMovePosition={onMovePosition} onRemoveNumber={onRemoveNumber} />
            </DropdownMenuContent>
          </DropdownMenu>
        ) : onRestoreNumber ? (
          <button
            type="button"
            onClick={onRestoreNumber}
            className="hidden md:block shrink-0 cursor-pointer rounded border border-dashed border-border/50 px-1.5 py-0.5 text-xs font-medium text-muted-foreground/60 outline-none hover:text-foreground hover:border-border focus:ring-1 focus:ring-ring -ml-1 mt-0.5"
            title="Add a priority number"
          >
            #
          </button>
        ) : null}
        {(position !== undefined || onRestoreNumber) && (
          <RankReasonPopover task={optimisticTask} position={position} isTop={false} className="hidden md:block -ml-1 mt-0.5" />
        )}
        {dragListeners && (
          <button
            type="button"
            aria-label="Drag to reorder"
            className="hidden md:block cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground shrink-0 -ml-1 mt-1"
            {...dragListeners}
            {...dragAttributes}
          >
            <GripVertical className="h-3.5 w-3.5" />
          </button>
        )}
        <div
          className="h-2 w-2 rounded-full shrink-0 mt-1.5"
          style={{ backgroundColor: cat.color }}
        />
        {editingTitle ? (
          <input
            autoFocus
            defaultValue={optimisticTask.title}
            onBlur={(e) => handleTitleChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") setEditingTitle(false);
            }}
            className="text-sm min-w-0 flex-1 rounded border border-border bg-background px-1.5 py-0.5 outline-none focus:ring-1 focus:ring-ring"
          />
        ) : (
          <Link
            href={`/tasks?highlight=${task.id}`}
            onClick={handleTitleClick}
            className="text-sm hover:underline break-words min-w-0 flex-1 line-clamp-2 md:line-clamp-none"
            title="Double-click to rename"
          >
            {optimisticTask.title}
          </Link>
        )}
        {task.recurringTaskId && (
          <Repeat className="h-3 w-3 shrink-0 text-muted-foreground mt-1" />
        )}
      </div>
      <div className="flex items-center gap-1 shrink-0 ml-1 md:ml-2">
        {editingDeadline ? (
          <input
            type="date"
            autoFocus
            defaultValue={optimisticTask.deadline ?? ""}
            className="text-xs cursor-pointer rounded border border-border bg-background px-1.5 py-0.5 outline-none focus:ring-1 focus:ring-ring"
            onClick={openNativePicker}
            onChange={(e) => handleDeadlineChange(e.target.value)}
            onBlur={(e) => handleDeadlineChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") { setEditingDeadline(false); }
            }}
          />
        ) : (
          <button
            type="button"
            className={`text-xs cursor-pointer whitespace-nowrap ${late ? "shrink-0 font-semibold tabular-nums text-destructive hover:underline" : `hidden md:inline text-muted-foreground hover:text-foreground ${optimisticTask.deadline ? "" : "md:opacity-0 md:group-hover:opacity-100 focus:opacity-100"}`}`}
            onClick={() => setEditingDeadline(true)}
            title={optimisticTask.deadline ? "Click to edit deadline" : "Add due date"}
          >
            {late ? (
              <>
                <span className="hidden md:inline">{late}</span>
                <span className="md:hidden">{daysLate(optimisticTask.deadline)}d late</span>
              </>
            ) : optimisticTask.deadline ? formatDateShort(optimisticTask.deadline) : "Add due date"}
          </button>
        )}
        {task.leverageScore && (
          <span className="whitespace-nowrap text-xs text-muted-foreground tabular-nums group-hover:hidden" title="Leverage score">
            {task.leverageScore}/10
          </span>
        )}
        {isRunning(task.id) && (
          <Button
            variant="ghost"
            size="icon"
            className="h-5 w-5 text-yellow-500 group-hover:hidden"
            onClick={() => pauseTimer(task.id)}
            title="Pause timer"
          >
            <Pause className="h-3 w-3" />
          </Button>
        )}
      </div>
      <div className="hidden items-center gap-1 shrink-0 ml-2 md:group-hover:flex">
        <Button
          variant="ghost"
          size="icon"
          className={`h-5 w-5 transition-opacity ${isRunning(task.id) ? "text-yellow-500" : "text-muted-foreground hover:text-green-500"}`}
          onClick={() => {
            if (isRunning(task.id)) {
              pauseTimer(task.id);
            } else {
              startTimer(task.id, task.title);
            }
          }}
          title={isRunning(task.id) ? "Pause timer" : hasTimer(task.id) ? "Resume timer" : "Start timer"}
        >
          {isRunning(task.id) ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3 fill-current" />}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-5 w-5 text-muted-foreground hover:text-primary"
          asChild
          title="Open notes"
        >
          <Link href={`/tasks/${task.id}`}>
            <FileText className="h-3 w-3" />
          </Link>
        </Button>
        <LogHoursDialog task={task} variant="icon" className="h-5 w-5" />
        <Button
          variant="ghost"
          size="icon"
          className="h-5 w-5 text-muted-foreground hover:text-primary"
          onClick={() => {
            if (onMoveUp) {
              onMoveUp();
              return;
            }
            startTransition(async () => {
              await promoteToTopPriority(task.id);
            });
          }}
          disabled={isPending || (onMoveUp && position === 1)}
          title={onMoveUp ? "Move up one position" : "Move to top priority"}
        >
          <ArrowUpToLine className="h-3 w-3" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-5 w-5 text-muted-foreground hover:text-green-400"
          onClick={startConfirm}
          title="Mark as done"
        >
          <Check className="h-3 w-3" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-5 w-5 text-muted-foreground hover:text-red-400"
          onClick={handleDismiss}
          disabled={isPending}
          title="Remove from focus"
        >
          <X className="h-3 w-3" />
        </Button>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="ml-1 h-7 w-7 shrink-0 text-muted-foreground md:hidden"
            title="Task actions"
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => {
              if (isRunning(task.id)) {
                pauseTimer(task.id);
              } else {
                startTimer(task.id, task.title);
              }
            }}
          >
            {isRunning(task.id) ? <Pause className="mr-2 h-4 w-4" /> : <Play className="mr-2 h-4 w-4" />}
            {isRunning(task.id) ? "Pause timer" : hasTimer(task.id) ? "Resume timer" : "Start timer"}
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href={`/tasks/${task.id}`}>
              <FileText className="mr-2 h-4 w-4" />
              Notes
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setEditingDeadline(true)}>
            <CalendarClock className="mr-2 h-4 w-4" />
            {optimisticTask.deadline ? "Edit due date" : "Add due date"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
            <LogHoursDialog task={task} variant="button" className="h-7 w-full justify-start px-0" />
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              if (onMoveUp) {
                onMoveUp();
                return;
              }
              startTransition(async () => {
                await promoteToTopPriority(task.id);
              });
            }}
            disabled={isPending}
          >
            <ArrowUpToLine className="mr-2 h-4 w-4" />
            {onMoveUp ? "Move up one position" : "Move to top priority"}
          </DropdownMenuItem>
          {position !== undefined && onMovePosition && positionCount ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <ListOrdered className="mr-2 h-4 w-4" />
                Set position (#{position})
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-64 min-w-16 overflow-y-auto">
                <PositionMenuItems position={position} positionCount={positionCount} onMovePosition={onMovePosition} onRemoveNumber={onRemoveNumber} />
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : onRestoreNumber ? (
            <DropdownMenuItem onClick={onRestoreNumber}>
              <Hash className="mr-2 h-4 w-4" />
              Add priority number
            </DropdownMenuItem>
          ) : null}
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
    </div>
  );
}

export function WeekQueue({ tasks, overdueIds, overdueTasks, topTaskIds = [], topTasks = [], unnumberedTasks = [] }: { tasks: Task[]; overdueIds?: Set<number>; overdueTasks?: Task[]; topTaskIds?: number[]; topTasks?: Pick<Task, "id" | "title">[]; unnumberedTasks?: Task[] }) {
  const positionOffset = topTaskIds.length;
  const [items, setItems] = useState(tasks);
  const [, startTransition] = useTransition();
  const { registerReorder, registerItems } = useFocusDnd();
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: "week-queue-drop" });
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    registerItems("week-queue", items.map((t) => t.id));
  }, [registerItems, items]);

  const tasksKey = tasks.map((t) => `${t.id}:${t.deadline ?? ""}:${t.updatedAt}`).join(",");
  const [prevTasksKey, setPrevTasksKey] = useState(tasksKey);
  if (tasksKey !== prevTasksKey) {
    setItems(tasks);
    setPrevTasksKey(tasksKey);
  }

  useEffect(() => {
    registerReorder("week-queue", (activeId: number, overId: number) => {
      const prev = itemsRef.current;
      const oldIndex = prev.findIndex((t) => t.id === activeId);
      const newIndex = prev.findIndex((t) => t.id === overId);
      if (oldIndex === -1 || newIndex === -1) return;
      const newItems = arrayMove(prev, oldIndex, newIndex);
      setItems(newItems);
      startTransition(async () => {
        await reorderFocusTasks(newItems.map((t) => t.id));
      });
    });
  }, [registerReorder, startTransition]);

  function moveToPosition(taskId: number, newIndex: number) {
    const prev = itemsRef.current;
    const oldIndex = prev.findIndex((t) => t.id === taskId);
    if (oldIndex === -1) return;
    const clamped = Math.max(0, Math.min(newIndex, prev.length - 1));
    if (clamped === oldIndex) return;
    const newItems = arrayMove(prev, oldIndex, clamped);
    setItems(newItems);
    startTransition(async () => {
      await reorderFocusTasks(newItems.map((t) => t.id));
    });
  }

  // Position numbers are global across the focus page: 1..offset are the top-priority
  // cards, the queue continues from offset+1. Picking a top slot promotes the task
  // into that exact card position.
  function selectPosition(taskId: number, globalIndex: number) {
    if (globalIndex < positionOffset) {
      startTransition(async () => {
        await setFocusPosition(taskId, globalIndex, [...topTaskIds, ...itemsRef.current.map((t) => t.id)], positionOffset);
      });
      return;
    }
    moveToPosition(taskId, globalIndex - positionOffset);
  }

  function handleRemoveNumber(taskId: number) {
    setItems((prev) => prev.filter((t) => t.id !== taskId));
    startTransition(async () => {
      await removeFocusNumber(taskId);
    });
  }

  function handleRestoreNumber(taskId: number) {
    startTransition(async () => {
      await restoreFocusNumber(taskId);
    });
  }

  const hasOverdue = overdueTasks && overdueTasks.length > 0;
  const isEmpty = items.length === 0 && !hasOverdue && unnumberedTasks.length === 0;

  return (
    <section ref={setDropRef} aria-labelledby="focus-this-week" className={`rounded-lg border bg-card px-3 py-2 text-card-foreground transition-colors md:px-3.5 ${isOver ? "ring-2 ring-primary/50 bg-primary/5" : ""}`}>
      <h2 id="focus-this-week" className="mb-1 flex items-baseline gap-2 text-sm font-semibold">
        This week <span className="text-[13px] font-medium text-muted-foreground tabular-nums">{items.length + unnumberedTasks.length}</span>
      </h2>
      <div>
        {isEmpty ? (
          <p className="text-sm text-muted-foreground">
            {isOver ? "Drop here to move into This Week" : "No tasks due this week."}
          </p>
        ) : (
          <div className="space-y-2">
            {items.length > 0 && (
              <SortableContext id="week-queue" items={items.map((t) => t.id)} strategy={verticalListSortingStrategy}>
                <div className="divide-y divide-border">
                  {items.map((task, index) => (
                    <SortableQueueItem key={task.id} task={task} position={positionOffset + index + 1} positionCount={positionOffset + items.length} onMovePosition={selectPosition} onRemoveNumber={() => handleRemoveNumber(task.id)} onMoveUp={() => selectPosition(task.id, positionOffset + index - 1)} isOverdue={overdueIds?.has(task.id)} />
                  ))}
                </div>
              </SortableContext>
            )}
            {hasOverdue && (
              <div className="divide-y divide-border">
                <h3 className="mt-1 flex items-baseline gap-2 text-sm font-semibold">
                  Overdue <span className="text-[13px] font-medium text-destructive tabular-nums">{overdueTasks.length}</span>
                </h3>
                {overdueTasks.map((task) => (
                  <QueueItem key={task.id} task={task} isOverdue />
                ))}
              </div>
            )}
            {unnumberedTasks.length > 0 && (
              <div className="divide-y divide-border">
                {unnumberedTasks.map((task) => (
                  <QueueItem key={task.id} task={task} isOverdue={overdueIds?.has(task.id)} onRestoreNumber={() => handleRestoreNumber(task.id)} />
                ))}
              </div>
            )}
          </div>
        )}
        <div className="mt-2">
          <QuickAddTask tasks={items} topTasks={topTasks} />
        </div>
      </div>
    </section>
  );
}
