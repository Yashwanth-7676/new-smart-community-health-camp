"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { cn } from "@/components/ui/cn";
import type { CampZoneId, CommandTone } from "@/components/command-center/types";

export interface ZoneRailItem {
  id: CampZoneId;
  label: string;
  shortLabel: string;
  statusLabel: string;
  tone: CommandTone;
  icon: ReactNode;
}

export type RoleAccent = "cyan" | "violet" | "amber" | "mint" | "coral";

interface ZoneRailProps {
  items: ZoneRailItem[];
  activeZone: CampZoneId;
  onSelectZone: (zone: CampZoneId) => void;
  roleAccent?: RoleAccent;
  ariaLabel?: string;
}

const DOT_TONES: Record<CommandTone, string> = {
  cyan: "bg-neon-cyan",
  blue: "bg-electric-blue",
  emerald: "bg-accent-mint",
  amber: "bg-accent-amber",
  crimson: "bg-accent-coral",
};

const ACTIVE_RAIL_ACCENT: Record<RoleAccent, string> = {
  cyan: "border-neon-cyan/60 bg-neon-cyan/15 text-neon-cyan shadow-cyan-glow",
  violet:
    "border-accent-violet/65 bg-accent-violet/18 text-violet-200 shadow-violet-glow",
  amber: "border-accent-amber/65 bg-accent-amber/18 text-amber-200 shadow-amber-glow",
  mint: "border-accent-mint/65 bg-accent-mint/18 text-accent-mint shadow-mint-glow",
  coral: "border-accent-coral/65 bg-accent-coral/18 text-rose-200 shadow-coral-glow",
};

const FOCUS_RING_ACCENT: Record<RoleAccent, string> = {
  cyan: "focus-visible:ring-neon-cyan",
  violet: "focus-visible:ring-accent-violet",
  amber: "focus-visible:ring-accent-amber",
  mint: "focus-visible:ring-accent-mint",
  coral: "focus-visible:ring-accent-coral",
};

/**
 * Responsive zone selector rail:
 * - Desktop (`lg+`): slim pill-shaped vertical icon rail with role accent active glow.
 * - Mobile (`< lg`): sticky bottom pill navigation bar synced with the isometric camp map.
 */
export function ZoneRail({
  items,
  activeZone,
  onSelectZone,
  roleAccent = "cyan",
  ariaLabel = "Camp site zones",
}: ZoneRailProps) {
  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
    orientation: "vertical" | "horizontal"
  ) => {
    const prevKey = orientation === "vertical" ? "ArrowUp" : "ArrowLeft";
    const nextKey = orientation === "vertical" ? "ArrowDown" : "ArrowRight";

    if (event.key === nextKey) {
      event.preventDefault();
      const next = items[(index + 1) % items.length];
      if (next) onSelectZone(next.id);
    } else if (event.key === prevKey) {
      event.preventDefault();
      const prev = items[(index - 1 + items.length) % items.length];
      if (prev) onSelectZone(prev.id);
    } else if (event.key === "Home") {
      event.preventDefault();
      if (items[0]) onSelectZone(items[0].id);
    } else if (event.key === "End") {
      event.preventDefault();
      const last = items[items.length - 1];
      if (last) onSelectZone(last.id);
    }
  };

  return (
    <>
      {/* Desktop Vertical Pill Icon Rail */}
      <nav
        aria-label={ariaLabel}
        className="hidden shrink-0 flex-col items-center gap-2 rounded-full border border-white/12 bg-obsidian/85 px-2 py-3 shadow-glass backdrop-blur-xl ring-1 ring-inset ring-white/[0.05] lg:flex"
      >
        {items.map((item, idx) => {
          const active = item.id === activeZone;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={`${item.label} (${item.statusLabel})`}
              aria-pressed={active}
              title={`${item.label} — ${item.statusLabel}`}
              onClick={() => onSelectZone(item.id)}
              onKeyDown={(e) => handleKeyDown(e, idx, "vertical")}
              className={cn(
                "group relative flex h-11 w-11 items-center justify-center rounded-full border transition-all duration-200 focus-visible:outline-none focus-visible:ring-2",
                FOCUS_RING_ACCENT[roleAccent],
                active
                  ? ACTIVE_RAIL_ACCENT[roleAccent]
                  : "border-transparent text-ink-secondary hover:border-white/15 hover:bg-white/[0.06] hover:text-ink-primary"
              )}
            >
              {item.icon}
              <span
                aria-hidden="true"
                className={cn(
                  "absolute bottom-1.5 right-1.5 h-1.5 w-1.5 rounded-full",
                  DOT_TONES[item.tone]
                )}
              />
              <span className="pointer-events-none absolute left-14 z-30 hidden whitespace-nowrap rounded-lg border border-white/15 bg-midnight/95 px-2.5 py-1 text-[11px] font-medium text-ink-primary shadow-glass group-hover:block group-focus-visible:block">
                {item.label} ·{" "}
                <span className="text-ink-secondary">{item.statusLabel}</span>
              </span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Bottom Bar */}
      <nav
        aria-label={`${ariaLabel} mobile bar`}
        className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-between gap-1 rounded-full border border-white/15 bg-obsidian/92 p-1.5 shadow-glass backdrop-blur-2xl ring-1 ring-inset ring-white/[0.06] lg:hidden"
      >
        {items.map((item, idx) => {
          const active = item.id === activeZone;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={`${item.label} (${item.statusLabel})`}
              aria-pressed={active}
              onClick={() => onSelectZone(item.id)}
              onKeyDown={(e) => handleKeyDown(e, idx, "horizontal")}
              className={cn(
                "flex min-h-[42px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1.5 py-1 text-[10px] font-medium transition-all focus-visible:outline-none focus-visible:ring-2",
                FOCUS_RING_ACCENT[roleAccent],
                active
                  ? ACTIVE_RAIL_ACCENT[roleAccent]
                  : "border border-transparent text-ink-secondary hover:text-ink-primary"
              )}
            >
              <span aria-hidden="true">{item.icon}</span>
              <span className="max-w-[58px] truncate">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
