"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, MapPin } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";
import { fadeSlideUp, viewportReveal } from "@/lib/animation/motion";

export function FinalCTASection() {
  return (
    <section className="pb-20 pt-8 sm:pb-28">
      <PageContainer>
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={viewportReveal}
          variants={fadeSlideUp}
        >
          <GlassCard
            variant="floating"
            className="relative overflow-hidden p-8 text-center sm:p-14"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-0 h-56 w-[480px] -translate-x-1/2 rounded-full bg-electric-blue/20 blur-[110px]"
            />

            <h2 className="text-page-title relative mx-auto max-w-2xl sm:text-4xl">
              Better Healthcare Starts With Stronger Communities.
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
              Discover scheduled camps near you or onboard as a healthcare organizer,
              physician, or community volunteer.
            </p>

            <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <Link
                href="/camps"
                className="glass-control inline-flex h-12 items-center gap-2 rounded-xl px-6 text-sm font-semibold text-ink-primary transition hover:border-neon-cyan/50 hover:text-neon-cyan sm:text-base"
              >
                <MapPin className="h-4 w-4 text-neon-cyan" />
                <span>Find a Health Camp</span>
              </Link>
              <Link
                href="/auth/register"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-neon-cyan/45 bg-gradient-to-r from-electric-blue to-blue-500 px-6 text-sm font-semibold text-ink-primary shadow-blue-glow transition hover:from-blue-500 hover:to-cyan-500 sm:text-base"
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </GlassCard>
        </motion.div>
      </PageContainer>
    </section>
  );
}
