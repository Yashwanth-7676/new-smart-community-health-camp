import { Loader2 } from "lucide-react";
import { cn } from "@/components/ui/cn";

interface SpinnerProps {
  size?: "sm" | "md" | "lg";
  label?: string;
  className?: string;
}

const SIZE_MAP = {
  sm: "h-4 w-4",
  md: "h-6 w-6",
  lg: "h-8 w-8",
};

export function Spinner({ size = "md", label = "Loading", className }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn("inline-flex items-center justify-center text-neon-cyan", className)}
    >
      <Loader2 className={cn("animate-spin", SIZE_MAP[size])} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
