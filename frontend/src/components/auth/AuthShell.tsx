"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import pulseMark from "@/assets/pulse-mark.svg";
import { PageContainer } from "@/components/layout/PageContainer";
import { cn } from "@/components/ui/cn";
import { APP_META } from "@/constants/theme";

interface AuthShellProps {
  eyebrow?: string;
  headline?: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
}

export function AuthShell({
  eyebrow = "PulseCamp Health",
  headline = "Healthcare, Connected.",
  description = "Coordinating community health camps, verified clinicians, volunteers, and patient care in one secure platform.",
  children,
  wide = false,
}: AuthShellProps) {
  return (
    <main className="min-h-[calc(100vh-4.5rem)] bg-soft-bg py-8 sm:py-12">
      <PageContainer>
        <div
          className={cn(
            "mx-auto grid overflow-hidden rounded-2xl border border-clinical-border bg-white shadow-teal-md lg:grid-cols-12",
            wide ? "max-w-6xl" : "max-w-5xl"
          )}
        >
          {/* Left Deep Forest-Teal Brand & Photography Panel */}
          <aside className="relative hidden flex-col justify-between overflow-hidden bg-forest-teal p-8 text-white lg:col-span-5 lg:flex">
            {/* Subtle ECG waveform decoration */}
            <svg
              aria-hidden="true"
              viewBox="0 0 600 90"
              fill="none"
              className="pointer-events-none absolute inset-x-0 bottom-20 w-full opacity-20"
            >
              <path
                d="M0 55 H140 L165 55 L178 28 L192 78 L208 16 L224 68 L236 55 H600"
                stroke="#2DD4BF"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            <div className="relative z-10 space-y-6">
              <Link href="/" className="inline-flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-clinical-teal">
                  <Image src={pulseMark} alt="" width={24} height={24} />
                </span>
                <div>
                  <span className="block font-display text-base font-bold tracking-tight text-white">
                    {APP_META.brandName}
                  </span>
                  <span className="block font-mono text-[10px] uppercase tracking-widest text-brand-mint">
                    {eyebrow}
                  </span>
                </div>
              </Link>

              <div className="overflow-hidden rounded-xl border border-white/15 bg-clinical-teal">
                <div className="relative aspect-[16/10] w-full">
                  <Image
                    src="/images/hero-health-camp.jpg"
                    alt="Doctor consulting a patient at a community health camp"
                    fill
                    sizes="(max-width: 1024px) 100vw, 40vw"
                    className="object-cover"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-forest-teal/75 via-transparent to-transparent"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-white">
                  {headline}
                </h1>
                <p className="text-sm leading-relaxed text-teal-100/85">{description}</p>
              </div>
            </div>

            <div className="relative z-10 mt-8 border-t border-white/15 pt-5">
              <div className="flex items-center gap-2 text-xs text-teal-100/85">
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-brand-mint"
                  aria-hidden="true"
                />
                <span>Role-isolated clinical access &amp; encrypted health records</span>
              </div>
            </div>
          </aside>

          {/* Right Form Panel */}
          <div className="bg-white p-6 sm:p-10 lg:col-span-7">{children}</div>
        </div>
      </PageContainer>
    </main>
  );
}
