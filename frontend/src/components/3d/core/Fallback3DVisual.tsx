import { Activity, ShieldCheck } from "lucide-react";

interface Fallback3DVisualProps {
  title?: string;
  subtitle?: string;
  onRetry?: () => void;
}

export function Fallback3DVisual({
  title = "3D Telemetry Fallback View",
  subtitle = "WebGL rendering is paused or unavailable on this device. Core healthcare workflows remain fully accessible.",
  onRetry,
}: Fallback3DVisualProps) {
  return (
    <div className="glass-card relative flex h-full min-h-[320px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl p-6 text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(0,217,255,0.14),transparent_60%)]"
      />
      <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-neon-cyan/35 bg-obsidian/80 text-neon-cyan shadow-cyan-glow">
        <Activity className="h-7 w-7" />
      </div>
      <h3 className="relative mt-4 font-display text-base font-semibold text-ink-primary">
        {title}
      </h3>
      <p className="relative mt-1.5 max-w-sm text-xs leading-relaxed text-ink-secondary">
        {subtitle}
      </p>
      <div className="relative mt-4 inline-flex items-center gap-1.5 rounded-full border border-clinical-emerald/30 bg-clinical-emerald/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
        <ShieldCheck className="h-3.5 w-3.5" />
        Accessible 2D Fallback Active
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="glass-control relative mt-4 rounded-xl px-3.5 py-1.5 text-xs font-medium text-neon-cyan transition hover:border-neon-cyan/50"
        >
          Retry 3D Initialization
        </button>
      ) : null}
    </div>
  );
}
