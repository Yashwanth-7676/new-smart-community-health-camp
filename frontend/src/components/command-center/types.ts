import type { ReactNode } from "react";

export type CampZoneId =
  "overview" | "registration" | "consultation" | "waiting" | "pharmacy";

export type CommandTone = "cyan" | "blue" | "emerald" | "amber" | "crimson";

export interface CommandCenterMetric {
  id: string;
  label: string;
  valueLabel: string;
  value: number;
  max: number;
  segments?: number;
  tone?: CommandTone;
  supportingText?: string;
}

export interface CommandCenterToggleItem {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  statusText: string;
  tone?: CommandTone;
  canEdit: boolean;
  loading?: boolean;
  onToggle?: (next: boolean) => void | Promise<void>;
}

export interface CommandCenterStatCardData {
  id: string;
  label: string;
  value: string;
  unit?: string;
  statusLabel?: string;
  tone?: CommandTone;
  meta?: string;
  zoneId?: CampZoneId;
  icon?: ReactNode;
}

export interface CommandCenterZoneDetailItem {
  id: string;
  title: string;
  subtitle?: string;
  badgeLabel?: string;
  tone?: CommandTone;
}

export interface CommandCenterZoneData {
  id: CampZoneId;
  label: string;
  shortLabel: string;
  subtitle: string;
  statusLabel: string;
  tone: CommandTone;
  summaryValue: string;
  summaryLabel: string;
  metrics: CommandCenterMetric[];
  toggles?: CommandCenterToggleItem[];
  highlights?: CommandCenterZoneDetailItem[];
  emptyMessage?: string;
  actionHref?: string;
  actionLabel?: string;
}

export interface CommandCenterCampChoice {
  id: string;
  title: string;
  locationLabel: string;
  lifecycleLabel: string;
  tone: CommandTone;
}
