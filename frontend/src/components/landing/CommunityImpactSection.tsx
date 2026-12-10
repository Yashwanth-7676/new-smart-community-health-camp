"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Building2, HeartHandshake, Stethoscope, Users } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
import { fadeSlideUp, viewportReveal } from "@/lib/animation/motion";

const STAKEHOLDER_ROLES = [
  {
    title: "For Patients",
    description:
      "Discover nearby camps, book appointments online, use QR check-in passes, and view prescriptions.",
    icon: Users,
  },
  {
    title: "For Doctors",
    description:
      "Manage assigned camp queues, record structured clinical consultations, and issue digital prescriptions.",
    icon: Stethoscope,
  },
  {
    title: "For Organizers",
    description:
      "Plan health camps, coordinate doctors and volunteers, and monitor attendance in real time.",
    icon: Building2,
  },
  {
    title: "For Volunteers",
    description:
      "Run walk-in registration assistance, scan patient QR passes, and coordinate on-site check-in.",
    icon: HeartHandshake,
  },
] as const;

export function CommunityImpactSection() {
  return (
    <section
      id="for-everyone"
      className="scroll-mt-24 border-t border-clinical-border bg-white py-16 sm:py-24"
    >
      <PageContainer>
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={viewportReveal}
            variants={fadeSlideUp}
            className="space-y-5 lg:col-span-5"
          >
            <Badge label="FOR EVERYONE IN THE CARE LOOP" tone="mint" dot />
            <h2 className="text-page-title text-forest-teal">
              One Coordinated Platform for Every Community Role.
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
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-forest-teal px-5 text-sm font-semibold text-white shadow-teal-sm transition hover:bg-clinical-teal"
              >
                <span>Join as Organizer, Doctor, or Volunteer</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/camps"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-clinical-border bg-white px-5 text-sm font-semibold text-forest-teal transition hover:border-brand-turquoise hover:bg-mint-surface"
              >
                <span>Explore Camps</span>
              </Link>
            </div>
          </motion.div>

          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={viewportReveal}
            variants={fadeSlideUp}
            className="grid gap-4 sm:grid-cols-2 lg:col-span-7"
          >
            {STAKEHOLDER_ROLES.map((role) => {
              const Icon = role.icon;
              return (
                <div
                  key={role.title}
                  className="rounded-2xl border border-clinical-border bg-soft-bg p-6 transition-all duration-200 hover:border-brand-turquoise/50 hover:bg-white hover:shadow-teal-sm"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-surface text-clinical-teal">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 font-display text-base font-semibold text-forest-teal">
                    {role.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
                    {role.description}
                  </p>
                </div>
              );
            })}
          </motion.div>
        </div>
      </PageContainer>
    </section>
  );
}
