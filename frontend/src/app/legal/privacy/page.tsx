import { Badge } from "@/components/data-display/Badge";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";

export default function PrivacyPolicyPage() {
  return (
    <main className="py-12">
      <PageContainer className="max-w-3xl space-y-5">
        <Breadcrumbs
          items={[{ label: "Home", href: "/" }, { label: "Privacy Policy" }]}
        />
        <GlassCard className="space-y-4 p-8">
          <Badge label="GOVERNANCE & PRIVACY" tone="cyan" />
          <h1 className="text-page-title">Privacy Policy</h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            PulseCamp Health follows strict least-privilege Role-Based Access Control
            (RBAC), field-level encryption for sensitive patient health information, and
            audit logging across clinical record access. Public community statistics
            expose only anonymized, aggregated data.
          </p>
        </GlassCard>
      </PageContainer>
    </main>
  );
}
