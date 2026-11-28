"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, ShieldCheck, Users } from "lucide-react";
import { Medical3DLoader } from "@/components/3d/core/Medical3DLoader";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
import { fadeSlideUp, staggerContainer } from "@/lib/animation/motion";

const LazyLanding3D = dynamic(() => import("@/components/3d/Landing3DCanvas"), {
  ssr: false,
  loading: () => <Medical3DLoader label="Preparing 3D Medical Visualization..." />,
});

export function HeroSection() {
  return (
    <section className="relative overflow-hidden pb-16 pt-10 sm:pb-24 sm:pt-16">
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
              <Badge label="SMART COMMUNITY HEALTH INFRASTRUCTURE" tone="cyan" dot />
            </motion.div>

            <motion.h1 variants={fadeSlideUp} className="text-display">
              Healthcare That Reaches{" "}
              <span className="bg-gradient-to-r from-electric-blue via-sky-400 to-neon-cyan bg-clip-text text-transparent">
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
              <Link
                href="/#camps"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-neon-cyan/45 bg-gradient-to-r from-electric-blue to-blue-500 px-6 text-sm font-semibold text-ink-primary shadow-blue-glow transition hover:from-blue-500 hover:to-cyan-500 sm:text-base"
              >
                <span>Explore Health Camps</span>
                <ArrowRight className="h-4 w-4" />
              </Link>

              <Link
                href="/auth/register"
                className="glass-control inline-flex h-12 items-center gap-2 rounded-xl px-6 text-sm font-semibold text-ink-primary transition hover:border-neon-cyan/50 hover:text-neon-cyan sm:text-base"
              >
                <Users className="h-4 w-4 text-neon-cyan" />
                <span>Join Our Community</span>
              </Link>
            </motion.div>

            <motion.div
              variants={fadeSlideUp}
              className="flex flex-wrap items-center gap-5 pt-2 text-xs text-ink-muted"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-clinical-emerald" />
                Role-isolated clinical records
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-neon-cyan" />5 integrated
                stakeholder portals
              </span>
            </motion.div>
          </motion.div>

          {/* Right 3D Medical Visualization Centerpiece */}
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="relative lg:col-span-6"
          >
            <div className="glass-floating relative h-[360px] w-full overflow-hidden rounded-3xl sm:h-[440px] lg:h-[520px]">
              <LazyLanding3D variant="hero" />

              <div className="pointer-events-none absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full border border-white/10 bg-midnight/80 px-3 py-1 font-mono text-[11px] text-ink-secondary backdrop-blur-md">
                  Interactive 3D · Drag to rotate
                </span>
                <span className="rounded-full border border-neon-cyan/25 bg-midnight/80 px-3 py-1 font-mono text-[11px] text-neon-cyan backdrop-blur-md">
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
