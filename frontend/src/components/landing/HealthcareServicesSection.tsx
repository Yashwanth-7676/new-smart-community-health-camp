"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowUpRight,
  CalendarPlus,
  ClipboardCheck,
  ShieldCheck,
} from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { fadeSlideUp, staggerContainer, viewportReveal } from "@/lib/animation/motion";

const CORE_FEATURES = [
  {
    id: "organize-camps",
    title: "Organize Camps",
    description:
      "Coordinate camp dates, venues, medical specialties, doctor rosters, and volunteer assignments from a single operational workspace.",
    icon: CalendarPlus,
    href: "/auth/register",
    cta: "Start organizing",
  },
  {
    id: "easy-registration",
    title: "Easy Registration",
    description:
      "Patients can discover nearby health camps, book consultation slots online, and check in swiftly with digital QR passes.",
    icon: ClipboardCheck,
    href: "/camps",
    cta: "Browse camps",
  },
  {
    id: "secure-records",
    title: "Secure Records",
    description:
      "Role-isolated clinical notes, vitals, and digital prescriptions ensure patient privacy while supporting seamless follow-up care.",
    icon: ShieldCheck,
    href: "/auth/login",
    cta: "Access portal",
  },
  {
    id: "real-time-insights",
    title: "Real-Time Insights",
    description:
      "Track camp attendance, consultation queues, and anonymized community health metrics to improve outreach planning.",
    icon: Activity,
    href: "/#impact",
    cta: "View telemetry",
  },
] as const;

interface HealthcareServicesSectionProps {
  onSelectService?: (keyword: string) => void;
}

export function HealthcareServicesSection({
  onSelectService,
}: HealthcareServicesSectionProps) {
  return (
    <section
      id="features"
      className="scroll-mt-24 border-y border-clinical-border bg-white py-16 sm:py-24"
    >
      <PageContainer>
        <SectionHeading
          badge="PLATFORM FEATURES"
          badgeTone="mint"
          title="Built for Smooth Community Health Camp Operations"
          description="Every workflow is purpose-built for organizers, clinicians, volunteers, and patients—eliminating paper bottlenecks and fragmented spreadsheets."
        />

        <motion.div
          variants={staggerContainer}
          initial="hidden"
          whileInView="visible"
          viewport={viewportReveal}
          className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4"
        >
          {CORE_FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <motion.div key={feature.id} variants={fadeSlideUp}>
                <div className="flex h-full flex-col justify-between rounded-2xl border border-clinical-border bg-soft-bg p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-turquoise/50 hover:bg-white hover:shadow-teal-md">
                  <div>
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-mint-surface text-clinical-teal">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-5 font-display text-lg font-semibold text-forest-teal">
                      {feature.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
                      {feature.description}
                    </p>
                  </div>

                  <div className="mt-6 border-t border-clinical-border pt-4">
                    {onSelectService && feature.id === "easy-registration" ? (
                      <a
                        href="#camps"
                        onClick={() => onSelectService("")}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-turquoise transition hover:text-forest-teal"
                      >
                        <span>{feature.cta}</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <Link
                        href={feature.href}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-turquoise transition hover:text-forest-teal"
                      >
                        <span>{feature.cta}</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      </PageContainer>
    </section>
  );
}
