export function Medical3DLoader({
  label = "Initializing 3D Medical Engine...",
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      className="glass-card relative flex h-full min-h-[360px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl p-6"
    >
      <div className="relative flex h-16 w-16 items-center justify-center">
        <span className="absolute inset-0 animate-ping rounded-full border border-neon-cyan/30" />
        <span className="h-12 w-12 animate-spin rounded-full border-2 border-electric-blue/30 border-t-neon-cyan" />
      </div>
      <p className="mt-4 font-mono text-xs tracking-wider text-neon-cyan">{label}</p>
      <p className="mt-1 text-xs text-ink-muted">
        Allocating shaders &amp; adaptive GPU viewport
      </p>
    </div>
  );
}
