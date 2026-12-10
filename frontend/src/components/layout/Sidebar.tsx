"use client";

import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

export interface SidebarItem {
  id: string;
  label: string;
  icon: ReactNode;
  badge?: string;
}

interface SidebarProps {
  title?: string;
  items: SidebarItem[];
  activeId: string;
  onSelect: (id: string) => void;
  className?: string;
}

export function Sidebar({
  title = "Workspace",
  items,
  activeId,
  onSelect,
  className,
}: SidebarProps) {
  return (
    <aside
      aria-label={title}
      className={cn(
        "flex flex-col rounded-2xl border border-clinical-border bg-white p-3 shadow-teal-sm",
        className
      )}
    >
      <p className="px-3 pb-2 pt-1 font-mono text-[11px] font-semibold uppercase tracking-widest text-ink-muted">
        {title}
      </p>
      <ul className="flex flex-col gap-1">
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium transition-all",
                  active
                    ? "border border-brand-turquoise/30 bg-mint-surface text-forest-teal shadow-teal-sm"
                    : "border border-transparent text-ink-secondary hover:bg-soft-bg hover:text-forest-teal"
                )}
              >
                <span className="flex items-center gap-2.5">
                  <span aria-hidden="true">{item.icon}</span>
                  <span>{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="rounded-full border border-clinical-border bg-soft-bg px-2 py-0.5 font-mono text-[10px] text-ink-secondary">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
