"use client";

import { motion } from "framer-motion";
import { CalendarCheck, FileHeart, MapPinned, Stethoscope } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { TiltCard } from "@/components/ui/TiltCard";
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
        <SectionHeading
          badge="HOW IT WORKS"
          badgeTone="amber"
          accent="warm"
          align="center"
          title="Four Clear Steps from Discovery to Care Continuity"
          description="Designed so patients, volunteers, and clinicians always know what happens next."
        />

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
            className="pointer-events-none absolute left-10 right-10 top-11 hidden h-px bg-gradient-to-r from-neon-cyan/45 via-accent-violet/50 to-accent-magenta/45 lg:block"
          />

          {STEPS.map((item, idx) => {
            const Icon = item.icon;
            const stepStyles = [
              "border-neon-cyan/40 text-neon-cyan shadow-cyan-glow",
              "border-accent-amber/40 text-accent-amber shadow-amber-glow",
              "border-accent-violet/40 text-accent-violet shadow-violet-glow",
              "border-accent-mint/40 text-accent-mint shadow-mint-glow",
            ][idx % 4];
            return (
              <motion.div key={item.step} variants={fadeSlideUp}>
                <TiltCard variant="interactive" className="relative h-full p-6">
                  <div className="flex items-center justify-between">
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-xl border bg-obsidian ${stepStyles}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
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
                </TiltCard>
              </motion.div>
            );
          })}
        </motion.div>
      </PageContainer>
    </section>
  );
}
