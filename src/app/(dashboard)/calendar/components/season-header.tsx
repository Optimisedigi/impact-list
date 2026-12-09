import type { MonthColumn } from "@/lib/calendar/year-grid";
import { SEASON_COLORS, SEASON_LABEL, seasonForMonth, type Season } from "@/lib/calendar/seasons";

interface SeasonHeaderProps {
  months: MonthColumn[];
  /** Highlights this month's name; omitted when viewing another year. */
  currentMonthIndex?: number | null;
}

// Renders a thin season line across the 12 month columns by grouping
// consecutive months with the same season, then the month names beneath.
export function SeasonHeader({ months, currentMonthIndex = null }: SeasonHeaderProps) {
  const groups: { season: Season; start: number; span: number }[] = [];
  for (const m of months) {
    const season = seasonForMonth(m.monthIndex);
    const last = groups[groups.length - 1];
    if (last && last.season === season) {
      last.span += 1;
    } else {
      groups.push({ season, start: m.monthIndex, span: 1 });
    }
  }

  return (
    <>
      {groups.map((g) => (
        <div
          key={`${g.season}-${g.start}`}
          className="border-r border-t-[3px] border-r-border bg-card px-2 pb-0.5 pt-1 text-[11px] leading-none text-muted-foreground"
          style={{
            gridColumn: `${g.start + 1} / span ${g.span}`,
            borderTopColor: SEASON_COLORS[g.season],
            scrollSnapAlign: "start",
          }}
        >
          {SEASON_LABEL[g.season]}
        </div>
      ))}
      {/* Month name row beneath the season line. */}
      {months.map((m) => (
        <div
          key={`name-${m.monthIndex}`}
          className={`border-b border-r border-border bg-card px-2 py-1 text-xs font-semibold sm:text-[13px] ${m.monthIndex === currentMonthIndex ? "text-primary" : "text-foreground"}`}
          style={{
            gridColumn: `${m.monthIndex + 1} / span 1`,
            scrollSnapAlign: "start",
          }}
          aria-current={m.monthIndex === currentMonthIndex ? "date" : undefined}
        >
          {m.monthName}
        </div>
      ))}
    </>
  );
}
