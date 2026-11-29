"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, MapPin } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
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
              className="pointer-events-none absolute left-1/4 top-0 h-56 w-[380px] -translate-x-1/2 rounded-full bg-accent-amber/15 blur-[110px]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 right-1/4 h-56 w-[400px] translate-x-1/2 rounded-full bg-accent-violet/20 blur-[120px]"
            />

            <h2 className="text-page-title relative mx-auto max-w-2xl bg-gradient-to-r from-ink-primary via-neon-cyan to-accent-violet bg-clip-text text-transparent sm:text-4xl">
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
                <MapPin className="h-4 w-4 text-neon-cyan" aria-hidden="true" />
                <span>Find a Health Camp</span>
              </Link>
              <GlowButton
                href="/auth/register"
                variant="primary"
                size="lg"
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Get Started
              </GlowButton>
            </div>
          </GlassCard>
        </motion.div>
      </PageContainer>
    </section>
  );
}
