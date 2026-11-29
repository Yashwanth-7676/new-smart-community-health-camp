"use client";

import { motion } from "framer-motion";
import { Compass, HeartHandshake, ShieldCheck } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { TiltCard } from "@/components/ui/TiltCard";
import { fadeSlideUp, viewportReveal } from "@/lib/animation/motion";

const MISSION_PILLARS = [
  {
    icon: Compass,
    title: "Closing the Preventive Care Gap",
    description:
      "Community health camps bring early screenings and physician access directly to neighborhoods that face distance or scheduling barriers.",
  },
  {
    icon: HeartHandshake,
    title: "Unified Multi-Role Coordination",
    description:
      "Organizers plan venues and rosters, volunteers streamline walk-in triage, and doctors focus cleanly on patient care.",
  },
  {
    icon: ShieldCheck,
    title: "Continuity Beyond Camp Day",
    description:
      "Every consultation, prescription, and screening summary remains securely accessible to the patient under strict privacy controls.",
  },
];

export function AboutMissionSection() {
  return (
    <section id="about" className="scroll-mt-24 py-16 sm:py-24">
      <PageContainer>
        <div className="grid items-center gap-10 lg:grid-cols-12">
          {/* Editorial SVG Architectural Visual */}
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={viewportReveal}
            variants={fadeSlideUp}
            className="lg:col-span-5"
          >
            <GlassCard variant="floating" className="relative overflow-hidden p-8">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-neon-cyan/15 blur-3xl"
              />
              <svg
                viewBox="0 0 360 280"
                className="w-full"
                role="img"
                aria-label="Diagram showing community members, organizers, volunteers, and doctors connected through PulseCamp"
              >
                <defs>
                  <linearGradient id="hubGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#8B5CF6" />
                    <stop offset="50%" stopColor="#00D9FF" />
                    <stop offset="100%" stopColor="#2DD4A0" />
                  </linearGradient>
                </defs>
                {/* Connection lines */}
                <line
                  x1="180"
                  y1="140"
                  x2="75"
                  y2="62"
                  stroke="#2DD4A0"
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <line
                  x1="180"
                  y1="140"
                  x2="285"
                  y2="62"
                  stroke="#00D9FF"
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <line
                  x1="180"
                  y1="140"
                  x2="75"
                  y2="218"
                  stroke="#FFB020"
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <line
                  x1="180"
                  y1="140"
                  x2="285"
                  y2="218"
                  stroke="#FF6B5B"
                  strokeOpacity="0.65"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />

                {/* Orbit ring */}
                <circle
                  cx="180"
                  cy="140"
                  r="88"
                  fill="none"
                  stroke="#38BDF8"
                  strokeOpacity="0.16"
                  strokeWidth="1"
                />

                {/* Center Core */}
                <circle
                  cx="180"
                  cy="140"
                  r="42"
                  fill="#0D1626"
                  stroke="url(#hubGrad)"
                  strokeWidth="2"
                />
                <path
                  d="M164 140H174L178 128L183 152L187 137L190 140H197"
                  fill="none"
                  stroke="#00D9FF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Nodes */}
                {[
                  { x: 75, y: 62, label: "Patients", stroke: "rgba(45, 212, 160, 0.55)" },
                  { x: 285, y: 62, label: "Doctors", stroke: "rgba(0, 217, 255, 0.55)" },
                  {
                    x: 75,
                    y: 218,
                    label: "Organizers",
                    stroke: "rgba(255, 176, 32, 0.55)",
                  },
                  {
                    x: 285,
                    y: 218,
                    label: "Volunteers",
                    stroke: "rgba(255, 107, 91, 0.55)",
                  },
                ].map((node) => (
                  <g key={node.label}>
                    <rect
                      x={node.x - 46}
                      y={node.y - 18}
                      width="92"
                      height="36"
                      rx="10"
                      fill="#111E30"
                      stroke={node.stroke}
                    />
                    <text
                      x={node.x}
                      y={node.y + 4}
                      textAnchor="middle"
                      fill="#F4F8FF"
                      fontSize="11"
                      fontWeight="600"
                    >
                      {node.label}
                    </text>
                  </g>
                ))}
              </svg>
              <p className="mt-4 text-center font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                One Coordinated Care Ecosystem
              </p>
            </GlassCard>
          </motion.div>

          {/* Editorial Narrative */}
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={viewportReveal}
            variants={fadeSlideUp}
            className="space-y-6 lg:col-span-7"
          >
            <SectionHeading
              badge="ABOUT OUR MISSION"
              badgeTone="violet"
              accent="violet"
              title="Preventive Healthcare Should Never Depend on Distance or Paperwork."
              description="Millions of people rely on local health camps for vital screenings and physician guidance—yet many camps still run on disconnected spreadsheets and paper slips. PulseCamp unifies camp logistics, clinical workflows, and patient health records into one calm, dependable digital foundation."
            />

            <div className="grid gap-4 pt-2 sm:grid-cols-3">
              {MISSION_PILLARS.map((pillar, idx) => {
                const Icon = pillar.icon;
                const iconTone =
                  idx === 0
                    ? "text-accent-amber"
                    : idx === 1
                      ? "text-accent-violet"
                      : "text-accent-mint";
                return (
                  <TiltCard key={pillar.title} variant="subtle" className="p-4">
                    <Icon className={`h-5 w-5 ${iconTone}`} aria-hidden="true" />
                    <h3 className="mt-3 font-display text-sm font-semibold text-ink-primary">
                      {pillar.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                      {pillar.description}
                    </p>
                  </TiltCard>
                );
              })}
            </div>
          </motion.div>
        </div>
      </PageContainer>
    </section>
  );
}
