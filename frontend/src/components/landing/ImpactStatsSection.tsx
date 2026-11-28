"use client";

import { motion } from "framer-motion";
import { Building2, MapPin, Stethoscope, Users } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
import { TiltCard } from "@/components/ui/TiltCard";
import { usePublicOverview } from "@/hooks/usePublicOverview";
import { fadeSlideUp, staggerContainer, viewportReveal } from "@/lib/animation/motion";

const STAT_DEFINITIONS = [
  {
    key: "camps",
    label: "Healthcare Camps Organized",
    icon: Building2,
    note: "Synced from PostgreSQL camp ledger",
  },
  {
    key: "patients",
    label: "Patients Served",
    icon: Users,
    note: "Anonymized aggregate count",
  },
  {
    key: "doctors",
    label: "Doctors Participating",
    icon: Stethoscope,
    note: "Verified licensed clinicians",
  },
  {
    key: "communities",
    label: "Communities Reached",
    icon: MapPin,
    note: "Registered camp venue regions",
  },
] as const;

export function ImpactStatsSection() {
  const { backendOnline, hasLiveDatabaseStats, loading } = usePublicOverview();

  return (
    <section className="py-10 sm:py-14" aria-label="Platform impact telemetry">
      <PageContainer>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-xs uppercase tracking-widest text-neon-cyan">
              Verified Telemetry Architecture
            </p>
            <h2 className="text-section-title mt-1">Community Outreach Readiness</h2>
          </div>
          <Badge
            label={
              loading
                ? "Checking Backend..."
                : backendOnline && hasLiveDatabaseStats
                  ? "Live Database Metrics"
                  : backendOnline
                    ? "API Online · Awaiting Live Camp Data"
                    : "Preview Mode · Backend Offline"
            }
            tone={backendOnline ? "cyan" : "amber"}
            dot
          />
        </div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={viewportReveal}
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {STAT_DEFINITIONS.map((stat) => {
            const Icon = stat.icon;
            return (
              <motion.div key={stat.key} variants={fadeSlideUp}>
                <TiltCard variant="interactive" className="h-full p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                      {stat.label}
                    </span>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-neon-cyan/25 bg-neon-cyan/10 text-neon-cyan">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="text-clinical-value mt-4 text-2xl font-bold text-ink-primary">
                    {loading ? "..." : "Pending Live DB"}
                  </p>
                  <p className="mt-1.5 text-xs text-ink-muted">{stat.note}</p>
                </TiltCard>
              </motion.div>
            );
          })}
        </motion.div>
      </PageContainer>
    </section>
  );
}
