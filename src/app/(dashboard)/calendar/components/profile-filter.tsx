"use client";

import { useEffect, useMemo, useState } from "react";
import type { ProfileWithColor } from "@/server/queries/calendar-profiles";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "calendar.filterOverrides";

interface ProfileFilterProps {
  profiles: ProfileWithColor[];
  hiddenIds: Set<number>;
  onToggle: (profileId: number) => void;
  className?: string;
}

interface Overrides {
  // Profile IDs the user explicitly shows (overrides "hide by default").
  forceShow: number[];
  // Profile IDs the user explicitly hides (overrides "show by default").
  forceHide: number[];
}

const EMPTY: Overrides = { forceShow: [], forceHide: [] };

function readOverrides(): Overrides {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<Overrides>;
    return {
      forceShow: Array.isArray(parsed.forceShow) ? parsed.forceShow : [],
      forceHide: Array.isArray(parsed.forceHide) ? parsed.forceHide : [],
    };
  } catch {
    return EMPTY;
  }
}

// Compute the effective `hiddenIds` set from server-side defaults + user
// overrides. Server defaults from `visibleByDefault` flow through unless the
// user has explicitly toggled that profile.
export function useHiddenProfiles(profiles: ProfileWithColor[]) {
  const [overrides, setOverrides] = useState<Overrides>(readOverrides);
  const hydrated = useHydrated();
  // Stored overrides only take effect after hydration, so the first client
  // render still matches the server-rendered defaults.
  const active = hydrated ? overrides : EMPTY;

  // Persist overrides whenever they change.
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
    } catch {
      // ignore
    }
  }, [overrides, hydrated]);

  const hiddenIds = useMemo(() => {
    const force = new Set(active.forceHide);
    const show = new Set(active.forceShow);
    const result = new Set<number>();
    for (const p of profiles) {
      if (show.has(p.id)) continue; // user wants it shown
      if (force.has(p.id) || !p.visibleByDefault) result.add(p.id);
    }
    return result;
  }, [profiles, active]);

  function toggle(profileId: number) {
    const profile = profiles.find((p) => p.id === profileId);
    if (!profile) return;
    const isHidden = hiddenIds.has(profileId);
    // Toggling means: flip the effective visibility. If the result agrees
    // with the server-side default, clear the override. Otherwise set it.
    const wantVisible = isHidden;
    const matchesDefault = wantVisible === profile.visibleByDefault;

    setOverrides((prev) => {
      const forceShow = new Set(prev.forceShow);
      const forceHide = new Set(prev.forceHide);
      forceShow.delete(profileId);
      forceHide.delete(profileId);
      if (!matchesDefault) {
        if (wantVisible) forceShow.add(profileId);
        else forceHide.add(profileId);
      }
      return {
        forceShow: [...forceShow],
        forceHide: [...forceHide],
      };
    });
  }

  return [hiddenIds, toggle] as const;
}

export function ProfileFilter({ profiles, hiddenIds, onToggle, className }: ProfileFilterProps) {
  if (profiles.length <= 1) return null;
  return (
    <div role="group" aria-label="Calendars shown" className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {profiles.map((p) => {
        const visible = !hiddenIds.has(p.id);
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={visible}
            onClick={() => onToggle(p.id)}
            className={cn(
              "inline-flex h-7 items-center gap-1.5 rounded-full border border-border px-2.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              visible
                ? "bg-muted font-semibold text-foreground"
                : "bg-card text-muted-foreground line-through decoration-muted-foreground/60 hover:text-foreground",
            )}
            title={visible ? `Hide ${p.name}` : `Show ${p.name}`}
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ background: p.colorValue, opacity: visible ? 1 : 0.5 }}
              aria-hidden="true"
            />
            <span>{p.name}</span>
          </button>
        );
      })}
    </div>
  );
}
