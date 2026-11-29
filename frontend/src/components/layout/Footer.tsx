import Image from "next/image";
import Link from "next/link";
import pulseMark from "@/assets/pulse-mark.svg";
import { PageContainer } from "@/components/layout/PageContainer";
import { HEALTHCARE_SERVICES } from "@/constants/landing";
import { APP_META } from "@/constants/theme";

export function Footer() {
  return (
    <footer
      id="contact"
      className="border-t border-white/10 bg-obsidian/70 backdrop-blur-xl"
    >
      <PageContainer className="py-14">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          {/* Brand & Mission */}
          <div className="space-y-4">
            <Link href="/" className="inline-flex items-center gap-3">
              <Image src={pulseMark} alt="PulseCamp Health" width={34} height={34} />
              <span className="font-display text-base font-bold text-ink-primary">
                {APP_META.brandName}
              </span>
            </Link>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Centralized healthcare camp infrastructure connecting organizers, verified
              clinicians, volunteers, and underserved communities.
            </p>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-mono text-xs font-semibold uppercase tracking-widest text-neon-cyan">
              Platform
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-ink-secondary">
              <li>
                <Link href="/#about" className="transition hover:text-ink-primary">
                  About Our Mission
                </Link>
              </li>
              <li>
                <Link href="/camps" className="transition hover:text-ink-primary">
                  Health Camp Directory
                </Link>
              </li>
              <li>
                <Link href="/auth/login" className="transition hover:text-ink-primary">
                  Member Login
                </Link>
              </li>
              <li>
                <Link href="/auth/register" className="transition hover:text-ink-primary">
                  Create Account
                </Link>
              </li>
              <li>
                <Link href="/3d-showcase" className="transition hover:text-ink-primary">
                  3D Visualization Engine
                </Link>
              </li>
            </ul>
          </div>

          {/* Healthcare Services */}
          <div>
            <h3 className="font-mono text-xs font-semibold uppercase tracking-widest text-accent-mint">
              Healthcare Services
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-ink-secondary">
              {HEALTHCARE_SERVICES.slice(0, 5).map((service) => (
                <li key={service.id}>
                  <Link href="/#services" className="transition hover:text-ink-primary">
                    {service.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact & Governance */}
          <div className="space-y-4">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-widest text-accent-violet">
              Contact &amp; Governance
            </h3>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Organizer onboarding, clinician credentialing, and community camp support
              requests are managed through the secure portal once active.
            </p>
            <Link
              href="/auth/register"
              className="glass-control inline-flex items-center rounded-xl px-3.5 py-2 text-xs font-semibold text-accent-amber transition hover:border-accent-amber/50"
            >
              Request Organizer Onboarding
            </Link>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-ink-muted sm:flex-row sm:items-center">
          <p>
            &copy; {new Date().getFullYear()} {APP_META.brandName} · {APP_META.fullName}.
          </p>
          <div className="flex flex-wrap gap-5">
            <Link href="/legal/privacy" className="transition hover:text-ink-primary">
              Privacy Policy
            </Link>
            <Link href="/legal/terms" className="transition hover:text-ink-primary">
              Terms of Service
            </Link>
            <Link href="/design-system" className="transition hover:text-ink-primary">
              Design System
            </Link>
          </div>
        </div>
      </PageContainer>
    </footer>
  );
}
