import { Badge, type BadgeTone } from "@/components/data-display/Badge";

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  className?: string;
}

export function StatusBadge({ label, tone = "neutral", className }: StatusBadgeProps) {
  return <Badge label={label} tone={tone} dot className={className} />;
}
