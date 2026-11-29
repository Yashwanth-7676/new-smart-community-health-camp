export function AmbientBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-midnight"
    >
      {/* Subtle deep midnight gradient */}
      <div className="absolute inset-0 bg-gradient-to-b from-midnight via-obsidian/80 to-midnight" />

      {/* Crisp saturated jewel-tone corner glows over deep #080D18 midnight */}
      <div className="absolute -left-24 -top-24 h-[300px] w-[300px] rounded-full bg-accent-magenta/[0.13] blur-[100px]" />
      <div className="absolute left-1/4 -top-20 h-[320px] w-[320px] rounded-full bg-neon-cyan/[0.13] blur-[110px]" />
      <div className="absolute -right-24 top-10 h-[360px] w-[360px] rounded-full bg-accent-violet/[0.17] blur-[115px]" />
      <div className="absolute right-12 top-1/2 h-[280px] w-[320px] rounded-full bg-accent-coral/[0.11] blur-[105px]" />
      <div className="absolute -bottom-16 left-1/3 h-[300px] w-[360px] rounded-full bg-accent-mint/[0.12] blur-[115px]" />

      {/* Precision geometric grid softly masked at edges */}
      <div
        className="bg-telemetry-grid absolute inset-0 opacity-75"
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
