import { Badge } from "@/components/data-display/Badge";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";

export default function TermsOfServicePage() {
  return (
    <main className="py-12">
      <PageContainer className="max-w-3xl space-y-5">
        <Breadcrumbs
          items={[{ label: "Home", href: "/" }, { label: "Terms of Service" }]}
        />
        <GlassCard className="space-y-4 p-8">
          <Badge label="PLATFORM TERMS" tone="blue" />
          <h1 className="text-page-title">Terms of Service</h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            PulseCamp Health coordinates community health camp logistics and
            clinician-authored records. Platform visualizations and future AI support
            tools are non-diagnostic aids and never replace evaluation by a licensed
            medical professional.
          </p>
        </GlassCard>
      </PageContainer>
    </main>
  );
}
