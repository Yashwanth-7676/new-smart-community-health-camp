import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, Mail, MapPin } from "lucide-react";
import pulseMark from "@/assets/pulse-mark.svg";
import { PageContainer } from "@/components/layout/PageContainer";
import { APP_META } from "@/constants/theme";

const QUICK_LINKS = [
  { label: "Home", href: "/" },
  { label: "About Our Mission", href: "/#about" },
  { label: "Health Camp Directory", href: "/camps" },
  { label: "Member Login", href: "/auth/login" },
  { label: "Create Account", href: "/auth/register" },
  { label: "3D Visualization Engine", href: "/3d-showcase" },
];

const HEALTHCARE_SERVICES = [
  "General Health Checkups",
  "Specialist Consultations",
  "Preventive Screenings",
  "Community Health Camps",
  "Volunteer Services",
];

const FOOTER_LINK_CLASS =
  "group/link inline-flex items-center gap-1.5 text-sm text-ink-secondary transition-colors duration-200 hover:text-neon-cyan focus-visible:text-neon-cyan";

export function Footer() {
  return (
    <footer
      id="contact"
      className="relative isolate overflow-hidden border-t border-white/10 bg-gradient-to-br from-[#070B14] via-[#0B1424] to-[#0A1020]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -left-32 -top-32 h-72 w-72 rounded-full bg-neon-cyan/[0.08] blur-3xl motion-safe:animate-pulse" />
        <div className="absolute -right-32 top-12 h-80 w-80 rounded-full bg-accent-violet/[0.08] blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(37,99,235,0.12),transparent_58%)]" />
      </div>

      <PageContainer className="relative py-12 sm:py-16">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5 backdrop-blur-xl transition-colors duration-300 hover:border-neon-cyan/20 sm:p-6">
            <Link href="/" className="mb-5 inline-flex items-center gap-3">
              <Image src={pulseMark} alt="" width={36} height={36} />
              <span className="font-display text-sm font-bold text-ink-primary">
                {APP_META.brandName}
              </span>
            </Link>
            <h2 className="font-display text-base font-semibold leading-snug text-ink-primary">
              About the Project
            </h2>
            <p className="mt-2 text-sm font-medium leading-relaxed text-neon-cyan">
              Smart Community Health Camp Management System
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
              A centralized healthcare platform connecting community health camps,
              organizers, verified healthcare professionals, volunteers, and underserved
              communities.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Developed with a vision of making healthcare services more accessible,
              organized, and efficient.
            </p>
          </section>

          <nav
            aria-label="Quick links"
            className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5 backdrop-blur-xl transition-colors duration-300 hover:border-electric-blue/30 sm:p-6"
          >
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-neon-cyan">
              Quick Links
            </h2>
            <ul className="mt-5 space-y-3">
              {QUICK_LINKS.map((item) => (
                <li key={item.label}>
                  <Link href={item.href} className={FOOTER_LINK_CLASS}>
                    <ChevronRight
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-neon-cyan/70 transition-transform duration-200 group-hover/link:translate-x-0.5"
                    />
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5 backdrop-blur-xl transition-colors duration-300 hover:border-emerald-400/20 sm:p-6">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-accent-mint">
              Healthcare Services
            </h2>
            <ul className="mt-5 space-y-3">
              {HEALTHCARE_SERVICES.map((service) => (
                <li key={service}>
                  <Link href="/#services" className={FOOTER_LINK_CLASS}>
                    <ChevronRight
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-accent-mint/70 transition-transform duration-200 group-hover/link:translate-x-0.5"
                    />
                    {service}
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-5 backdrop-blur-xl transition-colors duration-300 hover:border-accent-violet/25 sm:p-6">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-accent-violet">
              Developer &amp; Contact
            </h2>
            <p className="mt-5 text-xs font-medium uppercase tracking-[0.12em] text-ink-muted">
              Designed &amp; Developed By
            </p>
            <p className="mt-1 font-display text-lg font-semibold text-ink-primary">
              Yashwanth N.
            </p>
            <a
              href="mailto:yash991611@gmail.com"
              className="mt-5 inline-flex items-center gap-3 rounded-xl border border-neon-cyan/15 bg-neon-cyan/[0.06] p-3 transition-colors duration-200 hover:border-neon-cyan/40 hover:bg-neon-cyan/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon-cyan"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-neon-cyan/20 bg-neon-cyan/10 text-neon-cyan">
                <Mail aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-ink-muted">Email</span>
                <span className="block break-all text-sm font-medium text-ink-primary">
                  yash991611@gmail.com
                </span>
              </span>
              <ArrowUpRight
                aria-hidden="true"
                className="ml-auto h-4 w-4 shrink-0 text-neon-cyan"
              />
            </a>
            <div className="mt-4 flex items-start gap-3 text-sm leading-relaxed text-ink-secondary">
              <MapPin
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-accent-violet"
              />
              <p>Thandavapura Village, Mysuru District, Karnataka, India.</p>
            </div>
          </section>
        </div>

        <div className="mt-8 flex flex-col gap-5 border-t border-white/10 pt-6 sm:mt-10 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2 text-xs leading-relaxed text-ink-muted">
            <p>© 2026 Smart Community Health Camp Management System.</p>
            <p>
              Designed &amp; Developed with <span aria-label="love">❤️</span> by{" "}
              <span className="font-medium text-ink-secondary">Yashwanth N.</span>
            </p>
          </div>
          <nav aria-label="Legal links" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link
              href="/legal/privacy"
              className="text-xs text-ink-muted transition-colors hover:text-ink-primary focus-visible:text-ink-primary"
            >
              Privacy Policy
            </Link>
            <Link
              href="/legal/terms"
              className="text-xs text-ink-muted transition-colors hover:text-ink-primary focus-visible:text-ink-primary"
            >
              Terms &amp; Conditions
            </Link>
          </nav>
        </div>
      </PageContainer>
    </footer>
  );
}
