"use client";

import { motion } from "framer-motion";
import { CalendarPlus, ClipboardCheck, HeartPulse, Stethoscope } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { fadeSlideUp, staggerContainer, viewportReveal } from "@/lib/animation/motion";

const STEPS = [
  {
    step: "01",
    title: "Plan Camp",
    description:
      "Organizers schedule verified camp venues, set capacity, and assign doctors and community volunteers.",
    icon: CalendarPlus,
  },
  {
    step: "02",
    title: "Register",
    description:
      "Community members browse nearby camps, book a visit online, and receive a digital QR check-in pass.",
    icon: ClipboardCheck,
  },
  {
    step: "03",
    title: "Consult",
    description:
      "Volunteers streamline triage vitals while doctors conduct structured consultations with clear queue visibility.",
    icon: Stethoscope,
  },
  {
    step: "04",
    title: "Stay Healthy",
    description:
      "Patients access consultation summaries, prescriptions, and follow-up guidance anytime in their portal.",
    icon: HeartPulse,
  },
] as const;

export function HowItWorksSection() {
  return (
    <section className="bg-mint-surface/55 py-16 sm:py-24">
      <PageContainer>
        <SectionHeading
          badge="HOW IT WORKS"
          badgeTone="cyan"
          align="center"
          title="Four Simple Steps from Camp Planning to Continuity of Care"
          description="A clear, dependable workflow for organizers, medical teams, volunteers, and patients."
        />

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={viewportReveal}
          className="relative mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-12 right-12 top-11 hidden h-px bg-clinical-border lg:block"
          />

          {STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <motion.div key={item.step} variants={fadeSlideUp}>
                <div className="relative flex h-full flex-col rounded-2xl border border-clinical-border bg-white p-6 shadow-teal-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-turquoise/50 hover:shadow-teal-md">
                  <div className="flex items-center justify-between">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-forest-teal text-brand-mint">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-xs font-bold text-brand-turquoise">
                      STEP {item.step}
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-lg font-semibold text-forest-teal">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                    {item.description}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      </PageContainer>
    </section>
  );
}
