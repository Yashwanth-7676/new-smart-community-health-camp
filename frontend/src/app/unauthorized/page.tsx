"use client";

import Link from "next/link";
import { ShieldBan } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";

export default function UnauthorizedPage() {
  const { user } = useAuth();

  return (
    <main className="py-16">
      <PageContainer className="max-w-lg">
        <GlassCard variant="floating" className="space-y-5 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-red-200 bg-red-50 text-red-600">
            <ShieldBan className="h-7 w-7" />
          </div>
          <Badge label="HTTP 403 · RBAC GUARD" tone="crimson" />
          <h1 className="text-page-title">Unauthorized Access</h1>
          <p className="text-sm leading-relaxed text-ink-secondary">
            Your current role does not have permission to view this portal or resource.
            All role boundaries are enforced independently by the API.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href={user ? user.dashboard_path : "/auth/login"}
              className="inline-flex h-10 items-center rounded-xl bg-forest-teal px-5 text-sm font-semibold text-white shadow-teal-sm transition hover:bg-clinical-teal"
            >
              {user ? "Go to My Dashboard" : "Sign In"}
            </Link>
            <Link
              href="/"
              className="inline-flex h-10 items-center rounded-xl border border-clinical-border bg-white px-4 text-sm font-semibold text-forest-teal transition hover:border-brand-turquoise hover:bg-mint-surface"
            >
              Return Home
            </Link>
          </div>
        </GlassCard>
      </PageContainer>
    </main>
  );
}
