export function AmbientBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-midnight"
    >
      {/* Subtle deep midnight gradient */}
      <div className="absolute inset-0 bg-gradient-to-b from-midnight via-obsidian/80 to-midnight" />

      {/* Multi-accent atmospheric corner glows: warm amber/coral, violet, cyan & mint */}
      <div className="absolute -left-44 -top-36 h-[560px] w-[560px] rounded-full bg-accent-amber/[0.08] blur-[140px]" />
      <div className="absolute left-1/4 -top-24 h-[440px] w-[440px] rounded-full bg-electric-blue/[0.14] blur-[135px]" />
      <div className="absolute -right-32 top-8 h-[520px] w-[520px] rounded-full bg-accent-violet/[0.13] blur-[145px]" />
      <div className="absolute right-1/4 top-1/2 h-[380px] w-[440px] rounded-full bg-accent-coral/[0.07] blur-[150px]" />
      <div className="absolute bottom-0 left-1/3 h-[400px] w-[540px] rounded-full bg-accent-mint/[0.08] blur-[150px]" />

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
