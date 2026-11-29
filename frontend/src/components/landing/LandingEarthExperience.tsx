"use client";

import { useCallback, useMemo, useState } from "react";
import { Scene3DShell } from "@/components/3d/Scene3DShell";
import { usePublicOverview } from "@/hooks/usePublicOverview";
import { GlassCard } from "@/components/ui/GlassCard";
import { normalizeEarthCamps } from "@/components/landing/earthCampData";

export function LandingEarthExperience() {
  const [selectedCampId, setSelectedCampId] = useState<string | null>(null);
  const { camps, isDemoData } = usePublicOverview();
  const realCamps = useMemo(
    () => normalizeEarthCamps(camps, isDemoData),
    [camps, isDemoData]
  );
  const locatedCamps = useMemo(
    () => realCamps.filter((camp) => camp.coordinates !== null),
    [realCamps]
  );
  const selectedCamp = realCamps.find((camp) => camp.id === selectedCampId);
  const handleSelectCamp = useCallback((campId: string) => {
    setSelectedCampId(campId);
  }, []);

  return (
    <div className="space-y-3">
      <GlassCard
        variant="floating"
        className="relative h-[340px] overflow-hidden p-0 sm:h-[420px]"
      >
        <Scene3DShell
          scene="earth"
          ariaLabel="Interactive Earth globe centered on India; scheduled camp locations appear when coordinates are available"
          className="h-full w-full rounded-2xl"
          camps={realCamps}
          selectedCampId={selectedCamp?.coordinates ? selectedCamp.id : null}
          onSelectCamp={handleSelectCamp}
        />
        {selectedCamp ? (
          <div
            aria-live="polite"
            className="absolute bottom-4 left-4 rounded-xl border border-white/15 bg-midnight/95 px-4 py-3 text-sm text-ink-primary shadow-lg backdrop-blur-md"
          >
            <p className="font-semibold">{selectedCamp.name}</p>
            <p className="mt-1 text-xs text-ink-secondary">{selectedCamp.date}</p>
          </div>
        ) : null}
      </GlassCard>

      {locatedCamps.length === 0 ? (
        <p className="text-center text-sm text-ink-secondary">
          Camps appear here as they are scheduled.
        </p>
      ) : null}

      {realCamps.length > 0 ? (
        <ul aria-label="Scheduled health camps" className="grid gap-2 sm:grid-cols-3">
          {realCamps.map((camp) => (
            <li key={camp.id} className="list-none">
              <button
                type="button"
                onClick={() => handleSelectCamp(camp.id)}
                aria-label={`${camp.name}, ${camp.date}`}
                aria-pressed={selectedCampId === camp.id}
                className="w-full rounded-xl border border-white/10 bg-midnight/80 px-3 py-2 text-left text-sm text-ink-primary transition hover:border-neon-cyan/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon-cyan"
              >
                <span className="block font-medium">{camp.name}</span>
                <span className="mt-1 block text-xs text-ink-secondary">{camp.date}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <p className="text-center text-xs leading-relaxed text-ink-secondary">
        No external Earth textures are included; source and license status:
        docs/ASSETS.md.
      </p>
    </div>
  );
}
