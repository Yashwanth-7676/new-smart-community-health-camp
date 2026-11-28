"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthContext";
import { Spinner } from "@/components/feedback/Spinner";
import { PageContainer } from "@/components/layout/PageContainer";

export default function DashboardRouterPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/auth/login?next=/dashboard");
      return;
    }
    router.replace(user.dashboard_path);
  }, [user, loading, router]);

  return (
    <main className="py-20">
      <PageContainer className="flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" label="Routing to authorized portal" />
        <p className="font-mono text-xs text-ink-secondary">
          Redirecting to your authorized workspace...
        </p>
      </PageContainer>
    </main>
  );
}
