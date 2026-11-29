"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, ShieldCheck, Users } from "lucide-react";
import { Scene3DShell } from "@/components/3d/Scene3DShell";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlowButton } from "@/components/ui/GlowButton";
import { fadeSlideUp, staggerContainer } from "@/lib/animation/motion";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden pb-16 pt-10 sm:pb-24 sm:pt-16">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_28%_48%,rgba(8,13,24,0.58),transparent_72%)]"
      />
      <PageContainer>
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
          {/* Left Editorial Column */}
          <motion.div
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className="space-y-6 lg:col-span-6"
          >
            <motion.div variants={fadeSlideUp}>
              <Badge label="SMART COMMUNITY HEALTH INFRASTRUCTURE" tone="violet" dot />
            </motion.div>

            <motion.h1 variants={fadeSlideUp} className="text-display">
              Healthcare That Reaches{" "}
              <span className="bg-gradient-to-r from-neon-cyan via-violet-300 to-accent-magenta bg-clip-text text-transparent">
                Every Community.
              </span>
            </motion.h1>

            <motion.p
              variants={fadeSlideUp}
              className="max-w-xl text-base leading-relaxed text-ink-secondary sm:text-lg"
            >
              Connecting people, healthcare professionals and community health camps
              through one intelligent platform.
            </motion.p>

            <motion.div
              variants={fadeSlideUp}
              className="flex flex-wrap items-center gap-3.5 pt-1"
            >
              <GlowButton
                href="/#camps"
                variant="primary"
                size="lg"
                rightIcon={<ArrowRight className="h-4 w-4" />}
              >
                Explore Health Camps
              </GlowButton>

              <Link
                href="/auth/register"
                className="glass-control inline-flex h-12 items-center gap-2 rounded-xl px-6 text-sm font-semibold text-ink-primary transition hover:border-accent-mint/60 hover:text-accent-mint sm:text-base"
              >
                <Users className="h-4 w-4 text-accent-mint" aria-hidden="true" />
                <span>Join Our Community</span>
              </Link>
            </motion.div>

            <motion.div
              variants={fadeSlideUp}
              className="flex flex-wrap items-center gap-5 pt-2 text-xs text-ink-muted"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-accent-mint" aria-hidden="true" />
                Role-isolated clinical records
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-accent-amber"
                  aria-hidden="true"
                />
                5 integrated stakeholder portals
              </span>
            </motion.div>
          </motion.div>

          {/* Right 3D Low-Poly Floating Glass Clinic Centerpiece */}
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="relative lg:col-span-6"
          >
            <div className="glass-floating glass-border-aurora relative h-[360px] w-full overflow-hidden rounded-3xl sm:h-[440px] lg:h-[520px]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(139,92,246,0.16),transparent_42%),radial-gradient(circle_at_84%_22%,rgba(0,217,255,0.14),transparent_42%),radial-gradient(circle_at_50%_88%,rgba(45,212,160,0.12),transparent_45%)]"
              />
              <Scene3DShell
                scene="clinic"
                scrollLinked
                ariaLabel="Interactive 3D low-poly floating glass community clinic"
                className="h-full w-full rounded-3xl"
              />

              <div className="pointer-events-none absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full border border-white/10 bg-midnight/85 px-3 py-1 font-mono text-[11px] text-ink-secondary backdrop-blur-md">
                  Floating Glass Clinic · Drag or Scroll
                </span>
                <span className="rounded-full border border-accent-mint/35 bg-midnight/85 px-3 py-1 font-mono text-[11px] text-accent-mint backdrop-blur-md">
                  Spatial Model · Non-Diagnostic
                </span>
              </div>
            </div>
          </motion.div>
        </div>
      </PageContainer>
    </section>
  );
}
