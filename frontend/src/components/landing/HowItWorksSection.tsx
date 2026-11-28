"use client";

import { motion } from "framer-motion";
import { CalendarCheck, FileHeart, MapPinned, Stethoscope } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";
import { fadeSlideUp, staggerContainer, viewportReveal } from "@/lib/animation/motion";

const STEPS = [
  {
    step: "01",
    title: "Discover a Nearby Health Camp",
    description:
      "Browse verified community camps by district, available medical specialties, and session dates.",
    icon: MapPinned,
  },
  {
    step: "02",
    title: "Register for the Camp",
    description:
      "Reserve an appointment slot online or complete quick walk-in intake with volunteer support on site.",
    icon: CalendarCheck,
  },
  {
    step: "03",
    title: "Attend Healthcare Consultation",
    description:
      "Move seamlessly from triage vitals to your assigned physician consultation with live queue clarity.",
    icon: Stethoscope,
  },
  {
    step: "04",
    title: "Access Your Medical Information",
    description:
      "Review consultation summaries, screening notes, and downloadable prescriptions securely in your portal.",
    icon: FileHeart,
  },
];

export function HowItWorksSection() {
  return (
    <section className="py-16 sm:py-24">
      <PageContainer>
        <div className="mx-auto max-w-2xl text-center">
          <Badge label="HOW IT WORKS" tone="blue" />
          <h2 className="text-page-title mt-3">
            Four Clear Steps from Discovery to Care Continuity
          </h2>
          <p className="mt-2.5 text-sm text-ink-secondary sm:text-base">
            Designed so patients, volunteers, and clinicians always know what happens
            next.
          </p>
        </div>

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={viewportReveal}
          className="relative mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {/* Subtle horizontal connector on large screens */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-10 right-10 top-11 hidden h-px bg-gradient-to-r from-transparent via-neon-cyan/35 to-transparent lg:block"
          />

          {STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <motion.div key={item.step} variants={fadeSlideUp}>
                <GlassCard variant="interactive" className="relative h-full p-6">
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-neon-cyan/35 bg-obsidian text-neon-cyan shadow-cyan-glow">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="font-mono text-xs font-bold text-ink-muted">
                      STEP {item.step}
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-base font-semibold text-ink-primary">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                    {item.description}
                  </p>
                </GlassCard>
              </motion.div>
            );
          })}
        </motion.div>
      </PageContainer>
    </section>
  );
}
