"use client";

import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { cn } from "@/components/ui/cn";

export interface TabOption {
  id: string;
  label: string;
  icon?: ReactNode;
}

interface TabsProps {
  tabs: TabOption[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
  layoutGroupId?: string;
  className?: string;
}

export function Tabs({
  tabs,
  activeId,
  onChange,
  ariaLabel = "Section tabs",
  layoutGroupId = "default-tabs",
  className,
}: TabsProps) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "glass-control inline-flex max-w-full flex-wrap gap-1 rounded-xl p-1",
        className
      )}
    >
      {tabs.map((tab) => {
        const selected = tab.id === activeId;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={selected}
            onClick={() => onChange(tab.id)}
            className={cn(
              "relative flex min-h-[36px] items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors sm:text-sm",
              selected ? "text-neon-cyan" : "text-ink-secondary hover:text-ink-primary"
            )}
          >
            {selected ? (
              <motion.span
                layoutId={layoutGroupId}
                transition={{ type: "spring", stiffness: 400, damping: 30 }}
                className="absolute inset-0 -z-10 rounded-lg border border-neon-cyan/30 bg-electric-blue/20"
              />
            ) : null}
            {tab.icon ? <span aria-hidden="true">{tab.icon}</span> : null}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}
