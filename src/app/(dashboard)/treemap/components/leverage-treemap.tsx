"use client";

import { useRouter } from "next/navigation";
import { Treemap, ResponsiveContainer, Tooltip } from "recharts";
import { DEFAULT_CATEGORIES } from "@/lib/constants";
import type { CategoryKey } from "@/lib/constants";
import type { Task } from "@/types";
import { daysLeft } from "@/lib/time-utils";

interface TreemapItem {
  name: string;
  size: number;
  category: string;
  urgency: number;
  fill: string;
  leverageScore: number;
  priorityScore: number | null;
  taskId: number;
  [key: string]: unknown;
}

// Simple word wrap: split text into lines that fit within maxWidth
function wrapText(text: string, maxCharsPerLine: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (current.length + word.length + 1 <= maxCharsPerLine) {
      current = current ? current + " " + word : word;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function CustomContent(props: Record<string, unknown>) {
  const { x, y, width, height, name, fill, leverageScore } = props as {
    x: number;
    y: number;
    width: number;
    height: number;
    name: string;
    fill: string;
    leverageScore: number;
  };

  // The root node has no category colour; only task tiles render.
  if (!fill || width < 4 || height < 4) return null;

  const lev = leverageScore ?? 1;
  const padding = 8;
  const edge = 3;
  const innerWidth = width - padding * 2;
  const innerHeight = height - padding * 2 - edge;
  const fontSize = lev >= 7 ? 13 : 12;
  const lineHeight = fontSize * 1.3;
  const charsPerLine = Math.floor(innerWidth / (fontSize * 0.56));
  const scoreHeight = 15;
  const maxLines = Math.min(4, Math.floor((innerHeight - scoreHeight) / lineHeight));
  // Titles only where at least a readable line fits; small tiles rely on the tooltip.
  const showText = charsPerLine >= 8 && maxLines >= 1;
  const showScore = innerWidth >= 28 && innerHeight >= scoreHeight;

  let lines: string[] = [];
  if (showText) {
    const all = wrapText(name, charsPerLine);
    lines = all.slice(0, maxLines);
    if (all.length > maxLines) {
      const last = lines[lines.length - 1];
      lines[lines.length - 1] = (last.length > charsPerLine - 1 ? last.slice(0, charsPerLine - 1) : last) + "…";
    }
  }

  return (
    <g style={{ cursor: "pointer" }}>
      <title>{`${name}: leverage ${lev}/10`}</title>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        style={{ fill: `color-mix(in srgb, ${fill} 14%, var(--color-card))`, stroke: "var(--color-background)" }}
        strokeWidth={2}
      />
      <rect x={x + 1} y={y + 1} width={Math.max(0, width - 2)} height={edge} style={{ fill }} />
      {showScore && (
        <text
          x={x + padding}
          y={y + edge + padding + 10}
          fontSize={11}
          fontWeight="600"
          style={{ fill: "var(--color-muted-foreground)", pointerEvents: "none" }}
        >
          {lev}/10
        </text>
      )}
      {showText && lines.map((line, i) => (
        <text
          key={i}
          x={x + padding}
          y={y + edge + padding + scoreHeight + fontSize + i * lineHeight}
          fontSize={fontSize}
          fontWeight={lev >= 7 ? "600" : "500"}
          style={{ fill: "var(--color-foreground)", pointerEvents: "none" }}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

export function LeverageTreemap({ tasks }: { tasks: Task[] }) {
  const router = useRouter();
  const activeTasks = tasks.filter((t) => t.status !== "done" && (t.leverageScore ?? 0) > 0);

  if (activeTasks.length === 0) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border border-dashed text-muted-foreground">
        No active tasks with leverage scores. Run AI Scoring first.
      </div>
    );
  }

  const data: TreemapItem[] = activeTasks.map((t) => {
    const days = daysLeft(t.deadline);
    const urgency = days === null ? 0.5 : days <= 0 ? 1 : days <= 7 ? 0.8 : days <= 14 ? 0.6 : 0.4;
    const cat = DEFAULT_CATEGORIES[t.category as CategoryKey];
    const lev = t.leverageScore ?? 1;
    // Exponential sizing: high leverage dominates area dramatically
    // leverage 1 → 1, leverage 5 → 25, leverage 10 → 100
    const size = lev * lev;
    return {
      name: t.title,
      size,
      category: t.category,
      urgency,
      fill: cat?.color ?? "var(--color-muted-foreground)",
      leverageScore: lev,
      priorityScore: t.priorityScore,
      taskId: t.id,
    };
  });

  // Legend from categories in use
  const usedCategories = [...new Set(data.map((d) => d.category))];
  const legendItems = usedCategories.map((key) => {
    const cat = DEFAULT_CATEGORIES[key as CategoryKey];
    return { key, label: cat?.label ?? key, color: cat?.color ?? "var(--color-muted-foreground)" };
  });

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 px-2 shrink-0">
        {legendItems.map((item) => (
          <div key={item.key} className="flex items-center gap-1.5">
            <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
            <span className="text-xs text-muted-foreground">{item.label}</span>
          </div>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">Hover a tile for its full title.</span>
      </div>

      <div className="flex-1 min-h-0">
      <ResponsiveContainer width="100%" height="100%">
        <Treemap
          data={data}
          dataKey="size"
          aspectRatio={4 / 3}
          content={<CustomContent />}
          onClick={(entry: unknown) => { const e = entry as { taskId?: number }; if (e?.taskId) router.push(`/tasks?highlight=${e.taskId}`); }}
        >
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.[0]) return null;
              const d = payload[0].payload as TreemapItem;
              const cat = DEFAULT_CATEGORIES[d.category as CategoryKey];
              return (
                <div className="rounded-lg border bg-popover p-3 text-sm shadow-lg max-w-xs">
                  <p className="font-medium">{d.name}</p>
                  <div className="flex items-center gap-1.5 mt-1">
                    <div className="h-2 w-2 rounded-full" style={{ backgroundColor: cat?.color }} />
                    <span style={{ color: cat?.color }}>{cat?.label}</span>
                  </div>
                  <div className="mt-1 text-muted-foreground space-y-0.5">
                    <p>Leverage: {d.leverageScore} / 10</p>
                    <p>Priority: {d.priorityScore ?? "—"} / 10</p>
                  </div>
                </div>
              );
            }}
          />
        </Treemap>
      </ResponsiveContainer>
      </div>
    </div>
  );
}
