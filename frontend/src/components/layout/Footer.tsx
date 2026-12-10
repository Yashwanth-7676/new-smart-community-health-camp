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
  "group/link inline-flex items-center gap-1.5 text-sm text-teal-100/80 transition-colors duration-200 hover:text-brand-mint focus-visible:text-brand-mint";

export function Footer() {
  return (
    <footer
      id="contact"
      className="relative isolate border-t border-clinical-teal bg-forest-teal text-white"
    >
      <PageContainer className="py-12 sm:py-16">
        <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          <section className="rounded-2xl border border-white/10 bg-clinical-teal/40 p-6">
            <Link href="/" className="mb-5 inline-flex items-center gap-3">
              <Image src={pulseMark} alt="" width={34} height={34} />
              <span className="font-display text-base font-bold text-white">
                {APP_META.brandName}
              </span>
            </Link>
            <h2 className="font-display text-base font-semibold leading-snug text-white">
              About the Project
            </h2>
            <p className="mt-2 text-sm font-medium leading-relaxed text-brand-mint">
              Smart Community Health Camp Management System
            </p>
            <p className="mt-3 text-sm leading-relaxed text-teal-100/80">
              A centralized healthcare platform connecting community health camps,
              organizers, verified healthcare professionals, volunteers, and underserved
              communities.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-teal-200/70">
              Developed with a vision of making healthcare services more accessible,
              organized, and efficient.
            </p>
          </section>

          <nav
            aria-label="Quick links"
            className="rounded-2xl border border-white/10 bg-clinical-teal/40 p-6"
          >
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand-mint">
              Quick Links
            </h2>
            <ul className="mt-5 space-y-3">
              {QUICK_LINKS.map((item) => (
                <li key={item.label}>
                  <Link href={item.href} className={FOOTER_LINK_CLASS}>
                    <ChevronRight
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-brand-mint/80 transition-transform duration-200 group-hover/link:translate-x-0.5"
                    />
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <section className="rounded-2xl border border-white/10 bg-clinical-teal/40 p-6">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand-mint">
              Healthcare Services
            </h2>
            <ul className="mt-5 space-y-3">
              {HEALTHCARE_SERVICES.map((service) => (
                <li key={service}>
                  <Link href="/#features" className={FOOTER_LINK_CLASS}>
                    <ChevronRight
                      aria-hidden="true"
                      className="h-3.5 w-3.5 shrink-0 text-brand-mint/80 transition-transform duration-200 group-hover/link:translate-x-0.5"
                    />
                    {service}
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-white/10 bg-clinical-teal/40 p-6">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-brand-mint">
              Developer &amp; Contact
            </h2>
            <p className="mt-5 text-xs font-medium uppercase tracking-[0.12em] text-teal-200/70">
              Designed &amp; Developed By
            </p>
            <p className="mt-1 font-display text-lg font-semibold text-white">
              Yashwanth N.
            </p>
            <a
              href="mailto:yash991611@gmail.com"
              className="mt-5 inline-flex w-full items-center gap-3 rounded-xl border border-brand-mint/25 bg-forest-teal/70 p-3 transition-colors duration-200 hover:border-brand-mint/60 hover:bg-forest-teal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-mint"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-mint/15 text-brand-mint">
                <Mail aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-teal-200/75">Email</span>
                <span className="block break-all text-sm font-medium text-white">
                  yash991611@gmail.com
                </span>
              </span>
              <ArrowUpRight
                aria-hidden="true"
                className="ml-auto h-4 w-4 shrink-0 text-brand-mint"
              />
            </a>
            <div className="mt-4 flex items-start gap-3 text-sm leading-relaxed text-teal-100/80">
              <MapPin
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-brand-mint"
              />
              <p>Thandavapura Village, Mysuru District, Karnataka, India.</p>
            </div>
          </section>
        </div>

        <div className="mt-10 flex flex-col gap-5 border-t border-white/15 pt-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5 text-xs leading-relaxed text-teal-200/75">
            <p>© 2026 Smart Community Health Camp Management System.</p>
            <p>
              Designed &amp; Developed with <span aria-label="love">❤️</span> by{" "}
              <span className="font-medium text-white">Yashwanth N.</span>
            </p>
          </div>
          <nav aria-label="Legal links" className="flex flex-wrap gap-x-5 gap-y-2">
            <Link
              href="/legal/privacy"
              className="text-xs text-teal-200/80 transition-colors hover:text-brand-mint focus-visible:text-brand-mint"
            >
              Privacy Policy
            </Link>
            <Link
              href="/legal/terms"
              className="text-xs text-teal-200/80 transition-colors hover:text-brand-mint focus-visible:text-brand-mint"
            >
              Terms &amp; Conditions
            </Link>
          </nav>
        </div>
      </PageContainer>
    </footer>
  );
}
