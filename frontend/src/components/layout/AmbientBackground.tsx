export function AmbientBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-midnight"
    >
      {/* Subtle deep midnight gradient */}
      <div className="absolute inset-0 bg-gradient-to-b from-midnight via-obsidian/70 to-midnight" />

      {/* Subtle radial electric blue & atmospheric cyan lighting */}
      <div className="absolute -left-40 -top-40 h-[560px] w-[560px] rounded-full bg-electric-blue/15 blur-[130px]" />
      <div className="absolute -right-32 top-16 h-[480px] w-[480px] rounded-full bg-neon-cyan/10 blur-[140px]" />
      <div className="absolute bottom-0 left-1/3 h-[380px] w-[520px] rounded-full bg-electric-blue/10 blur-[150px]" />

      {/* Precision geometric grid softly masked at edges */}
      <div
        className="bg-telemetry-grid absolute inset-0 opacity-80"
        style={{
          maskImage:
            "radial-gradient(ellipse 75% 65% at 50% 35%, black 35%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 75% 65% at 50% 35%, black 35%, transparent 100%)",
        }}
      />
    </div>
  );
}
