"use client";

import { motion } from "framer-motion";
import { Building2, MapPin, Stethoscope, Users } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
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
    <section
      id="impact"
      className="scroll-mt-24 border-b border-clinical-border bg-white py-12 sm:py-16"
      aria-label="Platform impact telemetry"
    >
      <PageContainer>
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-brand-turquoise">
              Verified Telemetry Architecture
            </p>
            <h2 className="text-section-title mt-1 text-forest-teal">
              Community Outreach Readiness
            </h2>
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
            tone={backendOnline ? "mint" : "amber"}
            dot
          />
        </div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={viewportReveal}
          className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {STAT_DEFINITIONS.map((stat) => {
            const Icon = stat.icon;
            return (
              <motion.div key={stat.key} variants={fadeSlideUp}>
                <div className="flex h-full flex-col justify-between rounded-2xl border border-clinical-border bg-soft-bg p-5 transition-colors hover:border-brand-turquoise/45 hover:bg-white hover:shadow-teal-sm">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                      {stat.label}
                    </span>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mint-surface text-clinical-teal">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="text-clinical-value mt-4 text-2xl font-bold text-forest-teal">
                    {loading ? "..." : "Pending Live DB"}
                  </p>
                  <p className="mt-1.5 text-xs text-ink-muted">{stat.note}</p>
                </div>
              </motion.div>
            );
          })}
        </motion.div>

        <p className="mt-4 text-xs text-ink-muted">
          PulseCamp Health never displays fabricated patient or camp numbers. Aggregate
          metrics populate automatically once live camp records are published.
        </p>
      </PageContainer>
    </section>
  );
}
