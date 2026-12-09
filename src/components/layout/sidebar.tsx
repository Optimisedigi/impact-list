"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ListChecks,
  Target,
  ScatterChart,
  LayoutGrid,
  BarChart3,
  Calendar,
  GanttChart,
  Settings,
  Hourglass,
  History,
  Zap,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";
import { Button } from "@/components/ui/button";
import { useSidebar } from "./sidebar-context";

const icons = {
  "list-checks": ListChecks,
  target: Target,
  "scatter-chart": ScatterChart,
  "layout-grid": LayoutGrid,
  "bar-chart-3": BarChart3,
  calendar: Calendar,
  "gantt-chart": GanttChart,
  settings: Settings,
  hourglass: Hourglass,
  history: History,
} as const;

const NAV_ITEMS = [
  { href: "/focus", label: "Focus", icon: "target" as const },
  { href: "/tasks", label: "Tasks", icon: "list-checks" as const },
  { href: "/calendar", label: "Calendar", icon: "calendar" as const },
  { href: "/analytics", label: "Analytics", icon: "bar-chart-3" as const },
  { href: "/matrix", label: "Matrix", icon: "scatter-chart" as const },
  { href: "/treemap", label: "Treemap", icon: "layout-grid" as const },
  { href: "/timeline", label: "Timeline", icon: "gantt-chart" as const },
  { href: "/life-weeks", label: "Life in Weeks", icon: "hourglass" as const },
  { href: "/history", label: "Focus history", icon: "history" as const },
  { href: "/settings", label: "Settings", icon: "settings" as const },
];

export function Sidebar() {
  const pathname = usePathname();
  const { collapsed, setCollapsed, mobileOpen, closeMobile } = useSidebar();

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={closeMobile}
        />
      )}

      <aside
        className={cn(
          // Base styles
          "fixed left-0 top-0 z-40 h-screen flex-col border-r border-border bg-sidebar transition-[width] duration-200 motion-reduce:transition-none",
          // Desktop: always visible, width based on collapsed
          "hidden md:flex",
          collapsed ? "w-14 cursor-pointer hover:bg-sidebar-accent/50" : "w-44",
          // Mobile: slide-out drawer
          mobileOpen && "flex w-64 md:w-auto"
        )}
        onClick={collapsed ? () => setCollapsed(false) : undefined}
      >
        <div className={cn("flex h-14 items-center border-b border-border", collapsed ? "justify-center px-2" : "gap-2 pl-3 pr-1.5")}>
          {(!collapsed || mobileOpen) && (
            <>
              <Zap className="h-5 w-5 shrink-0 text-sidebar-foreground" aria-hidden="true" />
              <span className="text-base font-semibold tracking-tight">Impact List</span>
            </>
          )}
          {/* Hidden in the mobile drawer, which has its own open/close. */}
          <Button
            variant="ghost"
            size="icon"
            className={cn("h-8 w-8 text-muted-foreground hover:text-foreground max-md:hidden", !collapsed && "ml-auto")}
            onClick={(e) => {
              e.stopPropagation();
              setCollapsed(!collapsed);
            }}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </Button>
        </div>
        <nav aria-label="Main" className="flex-1 space-y-1 px-1.5 py-3">
          {NAV_ITEMS.map((item) => {
            const Icon = icons[item.icon];
            const isActive = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                onClick={closeMobile}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex items-center rounded-lg py-2 text-sm font-medium transition-colors",
                  collapsed ? "md:justify-center md:px-2" : "gap-2.5 px-3",
                  isActive
                    ? "bg-sidebar-accent text-sidebar-primary"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {(!collapsed || mobileOpen) && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>
        {(!collapsed || mobileOpen) && (
          <div className="border-t border-border px-3 py-2">
            <ThemeToggle />
          </div>
        )}
      </aside>
    </>
  );
}
