"use client";

import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, HeartPulse, ShieldCheck } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { fadeSlideUp, staggerContainer } from "@/lib/animation/motion";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-forest-teal text-white">
      {/* Subtle ECG-inspired background pulse line */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 220"
        fill="none"
        className="pointer-events-none absolute inset-x-0 bottom-0 w-full opacity-20"
      >
        <path
          d="M0 150 H320 L355 150 L372 108 L392 186 L416 64 L440 174 L458 150 H860 L895 150 L912 114 L930 178 L952 78 L972 168 L990 150 H1440"
          stroke="#2DD4BF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <PageContainer className="relative py-14 sm:py-20 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Left Editorial Column */}
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="space-y-6 lg:col-span-6"
          >
            <motion.div variants={fadeSlideUp}>
              <span className="inline-flex items-center gap-2 rounded-full border border-brand-mint/30 bg-clinical-teal/80 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-brand-mint">
                <HeartPulse className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Smart Community Health Camp Platform</span>
              </span>
            </motion.div>

            <motion.h1
              variants={fadeSlideUp}
              className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-[3.35rem]"
            >
              Bringing Better Healthcare{" "}
              <span className="text-brand-mint">Closer to Your Community</span>
            </motion.h1>

            <motion.p
              variants={fadeSlideUp}
              className="max-w-xl text-base leading-relaxed text-teal-100/85 sm:text-lg"
            >
              PulseCamp Health connects community organizers, licensed physicians,
              volunteers, and patients in one coordinated platform—making camp
              registration, consultations, and medical records seamless.
            </motion.p>

            <motion.div
              variants={fadeSlideUp}
              className="flex flex-wrap items-center gap-3.5 pt-2"
            >
              <Link
                href="/auth/register"
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-mint px-6 text-sm font-bold text-forest-teal shadow-teal-md transition hover:bg-[#5eead4] sm:text-base"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>

              <Link
                href="/#features"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 text-sm font-semibold text-white transition hover:border-brand-mint/60 hover:bg-white/15 sm:text-base"
              >
                <span>Learn More</span>
              </Link>
            </motion.div>

            <motion.div
              variants={fadeSlideUp}
              className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3 text-xs font-medium text-teal-100/80"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-brand-mint" aria-hidden="true" />
                Role-isolated clinical records
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-brand-mint" aria-hidden="true" />5
                integrated stakeholder portals
              </span>
            </motion.div>
          </motion.div>

          {/* Right Layered Healthcare Photography */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="relative lg:col-span-6"
          >
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-clinical-teal shadow-teal-lg">
              <div className="relative aspect-[4/3] w-full sm:aspect-[16/12]">
                <Image
                  src="/images/hero-health-camp.jpg"
                  alt="Physician consulting with a patient at a sunlit community health camp"
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover"
                />
                {/* Soft left-bottom edge blend into forest-teal */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-tr from-forest-teal/75 via-forest-teal/15 to-transparent"
                />
              </div>

              {/* Layered bottom clinical strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 bg-forest-teal/95 px-5 py-3.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-brand-mint" />
                  <span className="font-semibold text-white">
                    Verified Camp &amp; Clinical Coordination
                  </span>
                </div>
                <Link
                  href="/camps"
                  className="inline-flex items-center gap-1 font-semibold text-brand-mint hover:underline"
                >
                  <span>Browse Active Camps</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </motion.div>
        </div>
      </PageContainer>
    </section>
  );
}
