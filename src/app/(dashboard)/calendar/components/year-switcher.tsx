"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/* ui-design: keep arrow-link — chevrons are icon-only previous/next year buttons with aria-labels. */
interface YearSwitcherProps {
  year: number;
}

export function YearSwitcher({ year }: YearSwitcherProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  function navigate(to: number) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("year", String(to));
    startTransition(() => {
      router.push(`/calendar?${params.toString()}`);
    });
  }

  const options: number[] = [];
  for (let y = year - 5; y <= year + 5; y++) options.push(y);

  return (
    <div role="group" aria-label="Year" className="flex items-center rounded-md border border-border bg-card">
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-r-none"
        onClick={() => navigate(year - 1)}
        disabled={isPending}
        aria-label="Previous year"
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 rounded-none px-2 text-sm font-semibold tabular-nums" aria-label={`Year ${year}, choose another`}>
            {year}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="min-w-[100px]">
          {options.map((y) => (
            <DropdownMenuItem
              key={y}
              onSelect={() => navigate(y)}
              className={y === year ? "font-semibold" : ""}
            >
              {y}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8 rounded-l-none"
        onClick={() => navigate(year + 1)}
        disabled={isPending}
        aria-label="Next year"
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
}
