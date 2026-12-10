"use client";

import { motion } from "framer-motion";
import { Compass, HeartHandshake, ShieldCheck } from "lucide-react";
import { PageContainer } from "@/components/layout/PageContainer";
import { SectionHeading } from "@/components/ui/SectionHeading";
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
] as const;

export function AboutMissionSection() {
  return (
    <section id="about" className="scroll-mt-24 bg-soft-bg py-16 sm:py-24">
      <PageContainer>
        <div className="grid items-center gap-12 lg:grid-cols-12">
          {/* Clean Clinical Care Architecture Diagram */}
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={viewportReveal}
            variants={fadeSlideUp}
            className="lg:col-span-5"
          >
            <div className="rounded-2xl border border-clinical-border bg-white p-6 shadow-teal-md sm:p-8">
              <div className="mb-4 flex items-center justify-between border-b border-clinical-border pb-3">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-brand-turquoise">
                  Connected Care Network
                </span>
                <span className="h-2 w-2 rounded-full bg-brand-mint" />
              </div>
              <svg
                viewBox="0 0 360 280"
                className="w-full"
                role="img"
                aria-label="Diagram showing community members, organizers, volunteers, and doctors connected through PulseCamp"
              >
                <line
                  x1="180"
                  y1="140"
                  x2="75"
                  y2="62"
                  stroke="#0D9488"
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <line
                  x1="180"
                  y1="140"
                  x2="285"
                  y2="62"
                  stroke="#0F524C"
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <line
                  x1="180"
                  y1="140"
                  x2="75"
                  y2="218"
                  stroke="#0D9488"
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
                <line
                  x1="180"
                  y1="140"
                  x2="285"
                  y2="218"
                  stroke="#0F524C"
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />

                <circle
                  cx="180"
                  cy="140"
                  r="48"
                  fill="#EEF6F4"
                  stroke="#0D9488"
                  strokeWidth="1.5"
                />
                <circle cx="180" cy="140" r="34" fill="#0B3B36" />
                <text
                  x="180"
                  y="137"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="11"
                  fontWeight="700"
                  fontFamily="Space Grotesk, sans-serif"
                >
                  PulseCamp
                </text>
                <text
                  x="180"
                  y="151"
                  textAnchor="middle"
                  fill="#2DD4BF"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  CARE HUB
                </text>

                <g>
                  <rect
                    x="22"
                    y="36"
                    width="106"
                    height="46"
                    rx="10"
                    fill="#F7FAF9"
                    stroke="#DCE6E3"
                  />
                  <text
                    x="75"
                    y="57"
                    textAnchor="middle"
                    fill="#0B3B36"
                    fontSize="11"
                    fontWeight="600"
                  >
                    Patients
                  </text>
                  <text x="75" y="71" textAnchor="middle" fill="#46605B" fontSize="9">
                    Accessible Care
                  </text>
                </g>

                <g>
                  <rect
                    x="232"
                    y="36"
                    width="106"
                    height="46"
                    rx="10"
                    fill="#F7FAF9"
                    stroke="#DCE6E3"
                  />
                  <text
                    x="285"
                    y="57"
                    textAnchor="middle"
                    fill="#0B3B36"
                    fontSize="11"
                    fontWeight="600"
                  >
                    Doctors
                  </text>
                  <text x="285" y="71" textAnchor="middle" fill="#46605B" fontSize="9">
                    Verified Care
                  </text>
                </g>

                <g>
                  <rect
                    x="22"
                    y="196"
                    width="106"
                    height="46"
                    rx="10"
                    fill="#F7FAF9"
                    stroke="#DCE6E3"
                  />
                  <text
                    x="75"
                    y="217"
                    textAnchor="middle"
                    fill="#0B3B36"
                    fontSize="11"
                    fontWeight="600"
                  >
                    Organizers
                  </text>
                  <text x="75" y="231" textAnchor="middle" fill="#46605B" fontSize="9">
                    Camp Planning
                  </text>
                </g>

                <g>
                  <rect
                    x="232"
                    y="196"
                    width="106"
                    height="46"
                    rx="10"
                    fill="#F7FAF9"
                    stroke="#DCE6E3"
                  />
                  <text
                    x="285"
                    y="217"
                    textAnchor="middle"
                    fill="#0B3B36"
                    fontSize="11"
                    fontWeight="600"
                  >
                    Volunteers
                  </text>
                  <text x="285" y="231" textAnchor="middle" fill="#46605B" fontSize="9">
                    On-Site Triage
                  </text>
                </g>
              </svg>
            </div>
          </motion.div>

          {/* Right Editorial Pillars */}
          <motion.div
            initial="hidden"
            whileInView="visible"
            viewport={viewportReveal}
            variants={fadeSlideUp}
            className="space-y-6 lg:col-span-7"
          >
            <SectionHeading
              badge="ABOUT OUR MISSION"
              badgeTone="mint"
              title="Built for Community Healthcare Access & Operational Clarity"
              description="PulseCamp Health bridges local outreach teams and medical specialists with structured workflows—eliminating paper bottlenecks and fragmented spreadsheets."
            />

            <div className="grid gap-4 pt-2">
              {MISSION_PILLARS.map((pillar) => {
                const Icon = pillar.icon;
                return (
                  <div
                    key={pillar.title}
                    className="flex items-start gap-4 rounded-2xl border border-clinical-border bg-white p-5 shadow-teal-sm transition-colors hover:border-brand-turquoise/45"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mint-surface text-clinical-teal">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="font-display text-base font-semibold text-forest-teal">
                        {pillar.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                        {pillar.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </div>
      </PageContainer>
    </section>
  );
}
