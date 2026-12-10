import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Calendar, CheckCircle2, MapPin } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";
import { DEMO_CAMP_PREVIEWS } from "@/constants/landing";

interface CampDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function CampDetailPage({ params }: CampDetailPageProps) {
  const { id } = await params;
  const camp = DEMO_CAMP_PREVIEWS.find((item) => item.id === id);

  if (!camp) {
    notFound();
  }

  return (
    <main className="py-10 sm:py-14">
      <PageContainer className="max-w-4xl space-y-6">
        <Breadcrumbs
          items={[
            { label: "Home", href: "/" },
            { label: "Health Camps", href: "/camps" },
            { label: camp.city },
          ]}
        />

        <Alert
          variant="info"
          title="Demonstration Camp Preview"
          description="Live registration & PostgreSQL appointment slot booking will connect here in upcoming backend feature stages."
        />

        <GlassCard variant="floating" className="p-7 sm:p-10">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge label={camp.status} tone="cyan" dot />
            <Badge label={camp.registrationStatus} tone="neutral" />
          </div>

          <h1 className="text-page-title mt-4">{camp.title}</h1>
          <p className="mt-3 text-base leading-relaxed text-ink-secondary">
            {camp.overview}
          </p>

          <div className="mt-6 grid gap-4 rounded-2xl border border-clinical-border bg-soft-bg p-5 sm:grid-cols-2">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-5 w-5 text-brand-turquoise" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Location
                </p>
                <p className="mt-1 text-sm font-medium text-ink-primary">
                  {camp.location}
                </p>
                <p className="text-xs text-ink-secondary">{camp.city}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar className="mt-0.5 h-5 w-5 text-electric-blue" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Schedule Window
                </p>
                <p className="mt-1 text-sm font-medium text-ink-primary">
                  {camp.dateLabel}
                </p>
                <p className="font-mono text-xs text-ink-secondary">{camp.timeWindow}</p>
              </div>
            </div>
          </div>

          <div className="mt-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-ink-secondary">
              Planned Camp Services
            </h2>
            <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {camp.services.map((service) => (
                <li
                  key={service}
                  className="flex items-center gap-2 rounded-xl border border-clinical-border bg-soft-bg px-3.5 py-2.5 text-sm text-ink-primary"
                >
                  <CheckCircle2 className="h-4 w-4 text-clinical-emerald" />
                  <span>{service}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-clinical-border pt-6">
            <Link
              href="/camps"
              className="glass-control inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium text-ink-secondary transition hover:text-ink-primary"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back to Camps</span>
            </Link>
            <Link
              href="/auth/register"
              className="inline-flex h-10 items-center rounded-xl border border-neon-cyan/40 bg-electric-blue px-5 text-sm font-semibold text-white shadow-blue-glow transition hover:bg-blue-500"
            >
              Create Account to Register
            </Link>
          </div>
        </GlassCard>
      </PageContainer>
    </main>
  );
}
