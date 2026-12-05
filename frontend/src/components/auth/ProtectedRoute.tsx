"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthContext";
import { Spinner } from "@/components/feedback/Spinner";
import { PageContainer } from "@/components/layout/PageContainer";
import type { UserRole } from "@/types/auth";

interface ProtectedRouteProps {
  allowedRoles: UserRole[];
  requireActive?: boolean;
  children: ReactNode;
}

export function ProtectedRoute({
  allowedRoles,
  requireActive = true,
  children,
}: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;

    if (!user) {
      router.replace(`/auth/login?next=${encodeURIComponent(pathname)}`);
      return;
    }

    if (requireActive && user.account_status === "PENDING_VERIFICATION") {
      router.replace("/auth/verify-email");
      return;
    }

    if (user.must_change_password) {
      router.replace("/auth/change-password");
      return;
    }

    if (
      requireActive &&
      (user.account_status === "PENDING_APPROVAL" ||
        user.account_status === "REJECTED" ||
        user.account_status === "SUSPENDED")
    ) {
      router.replace("/auth/account-status");
      return;
    }

    if (!allowedRoles.includes(user.role)) {
      router.replace("/unauthorized");
    }
  }, [user, loading, allowedRoles, requireActive, router, pathname]);

  if (loading || !user || !allowedRoles.includes(user.role)) {
    return (
      <main className="py-20">
        <PageContainer className="flex flex-col items-center justify-center gap-3">
          <Spinner size="lg" label="Verifying authorized session" />
          <p className="font-mono text-xs text-ink-secondary">
            Validating server-backed session &amp; role permissions...
          </p>
        </PageContainer>
      </main>
    );
  }

  if (requireActive && user.account_status !== "ACTIVE") {
    return null;
  }

  return <>{children}</>;
}
