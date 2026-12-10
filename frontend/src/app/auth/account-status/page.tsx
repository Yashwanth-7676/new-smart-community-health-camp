"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, LogOut, RefreshCw, ShieldAlert } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { AuthShell } from "@/components/auth/AuthShell";
import { Badge } from "@/components/data-display/Badge";
import { Button } from "@/components/ui/Button";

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
    <AuthShell
      eyebrow="Governance Review"
      headline="Credential Verification"
      description="To protect patient care and camp operations, Doctor licenses and Organizer registrations are reviewed by a System Administrator."
    >
      <div className="mx-auto flex h-full max-w-md flex-col justify-center space-y-6">
        <div className="flex items-start gap-3.5">
          <span
            className={
              isRejectedOrSuspended
                ? "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600"
                : "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600"
            }
          >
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
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-forest-teal">
              {isRejectedOrSuspended
                ? "Account Access Restricted"
                : "Credential Review in Progress"}
            </h2>
          </div>
        </div>

        <p className="text-sm leading-relaxed text-ink-secondary">
          {isRejectedOrSuspended
            ? "Your account has been suspended or did not pass verification review. Please contact platform governance for assistance."
            : "Thank you for verifying your email. To safeguard patient care, Doctor licenses and Organizer registrations require System Administrator approval before dashboard access is granted."}
        </p>

        {user ? (
          <div className="rounded-xl border border-clinical-border bg-soft-bg p-4 text-xs text-ink-secondary">
            <p>
              Signed in as <strong className="text-forest-teal">{user.full_name}</strong>{" "}
              ({user.role})
            </p>
            {user.profile.license_number ? (
              <p className="mt-1 font-mono text-clinical-teal">
                License Ref: {user.profile.license_number}
              </p>
            ) : null}
            {user.profile.organization_name ? (
              <p className="mt-1 font-mono text-clinical-teal">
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
              className="inline-flex h-10 items-center rounded-xl border border-clinical-border bg-white px-4 text-sm font-semibold text-forest-teal transition hover:bg-mint-surface"
            >
              Return to Login
            </Link>
          )}
        </div>
      </div>
    </AuthShell>
  );
}
