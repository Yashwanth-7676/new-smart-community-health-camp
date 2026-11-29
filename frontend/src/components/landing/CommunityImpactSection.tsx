"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Globe2 } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlowButton } from "@/components/ui/GlowButton";
import { fadeSlideUp, viewportReveal } from "@/lib/animation/motion";
import { LandingEarthExperience } from "@/components/landing/LandingEarthExperience";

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
            <Badge label="COMMUNITY IMPACT" tone="mint" dot />
            <h2 className="text-page-title bg-gradient-to-r from-ink-primary via-accent-mint to-neon-cyan bg-clip-text text-transparent">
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
              <GlowButton
                href="/auth/register"
                variant="primary"
                size="md"
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Join as Organizer, Doctor, or Volunteer
              </GlowButton>
              <Link
                href="/3d-showcase"
                className="glass-control inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium text-ink-primary transition hover:border-neon-cyan/45 hover:text-neon-cyan"
              >
                <Globe2 className="h-4 w-4 text-neon-cyan" aria-hidden="true" />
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
            <LandingEarthExperience />
          </motion.div>
        </div>
      </PageContainer>
    </section>
  );
}
