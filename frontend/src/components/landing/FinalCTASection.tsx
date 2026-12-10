"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, MapPin } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { fadeSlideUp, viewportReveal } from "@/lib/animation/motion";

export function FinalCTASection() {
  return (
    <section className="bg-soft-bg pb-20 pt-8 sm:pb-24">
      <PageContainer>
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={viewportReveal}
          variants={fadeSlideUp}
        >
          <div className="relative overflow-hidden rounded-2xl bg-forest-teal p-8 text-center text-white shadow-teal-lg sm:p-14">
            {/* Subtle ECG line accent */}
            <svg
              aria-hidden="true"
              viewBox="0 0 1200 120"
              fill="none"
              className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 opacity-15"
            >
              <path
                d="M0 60 H420 L445 60 L460 30 L476 92 L494 18 L512 82 L526 60 H1200"
                stroke="#2DD4BF"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            <h2 className="relative mx-auto max-w-2xl font-display text-2xl font-bold tracking-tight text-white sm:text-4xl">
              Better Healthcare Starts With Stronger Communities.
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl text-sm leading-relaxed text-teal-100/85 sm:text-base">
              Discover scheduled camps near you or onboard as a healthcare organizer,
              physician, or community volunteer.
            </p>

            <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <Link
                href="/camps"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 text-sm font-semibold text-white transition hover:border-brand-mint/60 hover:bg-white/15 sm:text-base"
              >
                <MapPin className="h-4 w-4 text-brand-mint" aria-hidden="true" />
                <span>Find a Health Camp</span>
              </Link>
              <Link
                href="/auth/register"
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-mint px-6 text-sm font-bold text-forest-teal shadow-teal-md transition hover:bg-[#5eead4] sm:text-base"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </motion.div>
      </PageContainer>
    </section>
  );
}
