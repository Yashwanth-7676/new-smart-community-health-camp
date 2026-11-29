"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  HeartPulse,
  ShieldPlus,
  Stethoscope,
  Users,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { TiltCard } from "@/components/ui/TiltCard";
import { HEALTHCARE_SERVICES } from "@/constants/landing";
import { fadeSlideUp, staggerContainer, viewportReveal } from "@/lib/animation/motion";

const SERVICE_ICONS = [Stethoscope, HeartPulse, Activity, BookOpen, ShieldPlus, Users];

const SERVICE_ICON_ACCENTS = [
  "border-neon-cyan/35 bg-neon-cyan/12 text-neon-cyan",
  "border-accent-coral/35 bg-accent-coral/12 text-accent-coral",
  "border-accent-mint/35 bg-accent-mint/12 text-accent-mint",
  "border-accent-violet/35 bg-accent-violet/12 text-accent-violet",
  "border-accent-amber/35 bg-accent-amber/12 text-accent-amber",
  "border-accent-magenta/35 bg-accent-magenta/12 text-accent-magenta",
];

interface HealthcareServicesSectionProps {
  onSelectService?: (keyword: string) => void;
}

export function HealthcareServicesSection({
  onSelectService,
}: HealthcareServicesSectionProps) {
  return (
    <section id="services" className="scroll-mt-24 py-16 sm:py-24">
      <PageContainer>
        <SectionHeading
          badge="HEALTHCARE SERVICES"
          badgeTone="coral"
          accent="warm"
          title="Clinical & Community Programs Supported at Every Camp"
          description="Each service module activates based on the verified medical specialists and volunteers rostered for a specific community camp."
        />

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={viewportReveal}
          className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
        >
          {HEALTHCARE_SERVICES.map((service, idx) => {
            const Icon = SERVICE_ICONS[idx % SERVICE_ICONS.length];
            return (
              <motion.div key={service.id} variants={fadeSlideUp}>
                <TiltCard
                  variant="interactive"
                  className="flex h-full flex-col justify-between p-6"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span
                        className={`flex h-11 w-11 items-center justify-center rounded-xl border ${SERVICE_ICON_ACCENTS[idx % SERVICE_ICON_ACCENTS.length]}`}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <Badge label={service.statusNote} tone="neutral" />
                    </div>
                    <h3 className="mt-5 font-display text-lg font-semibold text-ink-primary">
                      {service.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
                      {service.description}
                    </p>
                  </div>

                  <div className="mt-6 border-t border-white/10 pt-4">
                    {onSelectService ? (
                      <a
                        href="#camps"
                        onClick={() => onSelectService(service.filterKeyword)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-neon-cyan transition hover:underline"
                      >
                        <span>Filter matching camps</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <Link
                        href={`/camps?q=${encodeURIComponent(service.filterKeyword)}`}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-neon-cyan transition hover:underline"
                      >
                        <span>Explore related camps</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                </TiltCard>
              </motion.div>
            );
          })}
        </motion.div>
      </PageContainer>
    </section>
  );
}
