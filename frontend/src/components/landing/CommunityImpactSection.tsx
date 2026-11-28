"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Globe2 } from "lucide-react";
import { Medical3DLoader } from "@/components/3d/core/Medical3DLoader";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";
import { fadeSlideUp, viewportReveal } from "@/lib/animation/motion";

const LazyGlobe3D = dynamic(() => import("@/components/3d/Landing3DCanvas"), {
  ssr: false,
  loading: () => <Medical3DLoader label="Loading Network Globe..." />,
});

export function CommunityImpactSection() {
  return (
    <section className="py-16 sm:py-24">
      <PageContainer>
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={viewportReveal}
            variants={fadeSlideUp}
            className="space-y-5 lg:col-span-6"
          >
            <Badge label="COMMUNITY IMPACT" tone="emerald" dot />
            <h2 className="text-page-title">
              Accessible Preventive Care Strengthens Every Neighborhood.
            </h2>
            <p className="text-base leading-relaxed text-ink-secondary">
              When local organizers, volunteer coordinators, and physicians share a single
              operational system, camps run with shorter wait times, transparent capacity
              planning, and lasting clinical follow-through.
            </p>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Anonymized community health insights help planners identify where mobile
              screenings and specialist outreach are needed most—while keeping individual
              patient records strictly confidential.
            </p>

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/auth/register"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-neon-cyan/40 bg-electric-blue px-5 text-sm font-semibold text-white shadow-blue-glow transition hover:bg-blue-500"
              >
                <span>Join as Organizer, Doctor, or Volunteer</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/3d-showcase"
                className="glass-control inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium text-ink-primary transition hover:border-neon-cyan/45 hover:text-neon-cyan"
              >
                <Globe2 className="h-4 w-4 text-neon-cyan" />
                <span>Inspect 3D Network</span>
              </Link>
            </div>
          </motion.div>

          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={viewportReveal}
            variants={fadeSlideUp}
            className="lg:col-span-6"
          >
            <GlassCard
              variant="floating"
              className="relative h-[340px] overflow-hidden p-0 sm:h-[420px]"
            >
              <LazyGlobe3D variant="globe" />
              <div className="pointer-events-none absolute left-4 top-4">
                <Badge label="TEMPORARY DEMO HUB NODES" tone="cyan" dot />
              </div>
              <div className="pointer-events-none absolute bottom-4 left-4 right-4 text-center">
                <span className="rounded-full border border-white/10 bg-midnight/80 px-3 py-1 font-mono text-[11px] text-ink-secondary backdrop-blur-md">
                  Architecture prepared for live PostgreSQL camp coordinates
                </span>
              </div>
            </GlassCard>
          </motion.div>
        </div>
      </PageContainer>
    </section>
  );
}
