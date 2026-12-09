import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { formatDateShort } from "@/lib/time-utils";
import type { Task } from "@/types";
import { FocusStar } from "./focus-star";

/** Tasks removed from the Focus board, each with a star to bring it back. Folded away by default. */
export function RemovedFromFocus({ tasks }: { tasks: Task[] }) {
  if (tasks.length === 0) return null;

  return (
    <details className="group rounded-lg border bg-card px-3.5 py-2 text-card-foreground">
      <summary className="flex cursor-pointer list-none items-baseline gap-2 rounded text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 self-center text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
        />
        Removed from focus
        <span className="text-[13px] font-medium text-muted-foreground tabular-nums">{tasks.length}</span>
      </summary>
      <p className="mt-1.5 text-xs text-muted-foreground">Star a task to bring it back to the board.</p>
      <ul className="mt-1">
        {tasks.map((task) => (
          <li
            key={task.id}
            className="flex flex-wrap items-center gap-2 border-b border-border py-1.5 last:border-b-0"
          >
            <FocusStar task={task} />
            <Link
              href={`/tasks?highlight=${task.id}`}
              className="min-w-0 flex-1 text-sm hover:underline break-words"
            >
              {task.title}
            </Link>
            {task.dismissedFromFocus && (
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                Removed {formatDateShort(task.dismissedFromFocus)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
