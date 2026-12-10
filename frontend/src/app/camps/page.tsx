import { CampDiscoverySection } from "@/components/landing/CampDiscoverySection";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { PageContainer } from "@/components/layout/PageContainer";

interface CampsPageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function CampsPage({ searchParams }: CampsPageProps) {
  const { q = "" } = await searchParams;

  return (
    <main className="py-8">
      <PageContainer>
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Health Camps" }]} />
      </PageContainer>
      <CampDiscoverySection initialQuery={q} headingAs="h1" />
    </main>
  );
}
