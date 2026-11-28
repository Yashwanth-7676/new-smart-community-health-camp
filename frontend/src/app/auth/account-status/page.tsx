"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, LogOut, RefreshCw, ShieldAlert } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";

export default function AccountStatusPage() {
  const { user, refreshUser, logout } = useAuth();
  const router = useRouter();

  const handleRefresh = async () => {
    const updated = await refreshUser();
    if (updated && updated.account_status === "ACTIVE") {
      router.push(updated.dashboard_path);
    }
  };

  const isRejectedOrSuspended =
    user?.account_status === "REJECTED" || user?.account_status === "SUSPENDED";

  return (
    <main className="py-14">
      <PageContainer className="max-w-xl">
        <GlassCard variant="floating" className="space-y-6 p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-triage-amber/35 bg-triage-amber/10 text-triage-amber">
              {isRejectedOrSuspended ? (
                <ShieldAlert className="h-6 w-6" />
              ) : (
                <Clock className="h-6 w-6" />
              )}
            </span>
            <div>
              <Badge
                label={user?.account_status ?? "PENDING_APPROVAL"}
                tone={isRejectedOrSuspended ? "crimson" : "amber"}
                dot
              />
              <h1 className="text-page-title mt-2">
                {isRejectedOrSuspended
                  ? "Account Access Restricted"
                  : "Credential Review in Progress"}
              </h1>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-ink-secondary">
            {isRejectedOrSuspended
              ? "Your account has been suspended or did not pass verification review. Please contact platform governance for assistance."
              : "Thank you for verifying your email. To safeguard patient care, Doctor licenses and Organizer registrations require System Administrator approval before dashboard access is granted."}
          </p>

          {user ? (
            <div className="rounded-xl border border-white/10 bg-obsidian/70 p-4 text-xs text-ink-secondary">
              <p>
                Signed in as{" "}
                <strong className="text-ink-primary">{user.full_name}</strong> (
                {user.role})
              </p>
              {user.profile.license_number ? (
                <p className="mt-1 font-mono text-neon-cyan">
                  License Ref: {user.profile.license_number}
                </p>
              ) : null}
              {user.profile.organization_name ? (
                <p className="mt-1 font-mono text-neon-cyan">
                  Organization: {user.profile.organization_name}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <Button
              variant="primary"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void handleRefresh()}
            >
              Check Approval Status
            </Button>
            {user ? (
              <Button
                variant="outline"
                leftIcon={<LogOut className="h-4 w-4" />}
                onClick={async () => {
                  await logout();
                  router.push("/auth/login");
                }}
              >
                Sign Out
              </Button>
            ) : (
              <Link
                href="/auth/login"
                className="glass-control inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium text-ink-primary"
              >
                Return to Login
              </Link>
            )}
          </div>
        </GlassCard>
      </PageContainer>
    </main>
  );
}
