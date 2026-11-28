"use client";

import { useState } from "react";
import Link from "next/link";
import { KeyRound, Lock, LogOut, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { ConfirmDialog } from "@/components/feedback/Dialog";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { forgotPasswordRequest } from "@/services/auth.service";

export default function PatientSettingsPage() {
  const { user, logout } = useAuth();
  const { pushToast } = useToast();
  const [sendingReset, setSendingReset] = useState(false);
  const [resetRequested, setResetRequested] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);

  const handlePasswordReset = async () => {
    if (!user?.email) return;
    setSendingReset(true);
    try {
      const res = await forgotPasswordRequest(user.email);
      setResetRequested(true);
      pushToast({
        title: "Password Reset Email Initiated",
        description: res.message,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Could not request password reset",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Account & Privacy Settings</h1>
        <p className="text-sm text-ink-secondary">
          Manage account security, password recovery, and patient data protection
          controls.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard className="space-y-4 p-6">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-neon-cyan" />
            <h2 className="font-display text-base font-bold text-ink-primary">
              Account Access & Identity
            </h2>
          </div>

          <div className="space-y-3 rounded-xl border border-white/10 bg-deep-navy/70 p-4 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-muted">Signed in Email</span>
              <span className="font-medium text-ink-primary">{user?.email ?? "—"}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-muted">Portal Role</span>
              <Badge tone="cyan" label={user?.role ?? "PATIENT"} />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-muted">Account Status</span>
              <Badge tone="emerald" label={user?.account_status ?? "ACTIVE"} />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-ink-muted">Email Verification</span>
              <Badge
                tone={user?.is_email_verified ? "emerald" : "amber"}
                label={user?.is_email_verified ? "Verified" : "Unverified"}
              />
            </div>
          </div>

          <p className="text-xs text-ink-muted">
            Role permissions and clinical record ownership policies are enforced
            server-side and cannot be elevated from the patient portal.
          </p>
        </GlassCard>

        <GlassCard className="space-y-4 p-6">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-electric-blue" />
            <h2 className="font-display text-base font-bold text-ink-primary">
              Password & Session Security
            </h2>
          </div>

          <p className="text-sm text-ink-secondary">
            Need to rotate your password? Request a time-limited reset token sent to{" "}
            <span className="font-medium text-ink-primary">{user?.email}</span>.
          </p>

          {resetRequested ? (
            <Alert
              variant="success"
              title="Reset Instructions Sent"
              description="Check your verified inbox (or development server logs in local mode) for your single-use password reset link."
            />
          ) : null}

          <div className="flex flex-wrap gap-3 pt-1">
            <Button
              variant="secondary"
              leftIcon={<Lock className="h-4 w-4" />}
              loading={sendingReset}
              onClick={handlePasswordReset}
            >
              Send Password Reset Link
            </Button>
            <Button
              variant="danger"
              leftIcon={<LogOut className="h-4 w-4" />}
              onClick={() => setLogoutOpen(true)}
            >
              Sign Out Session
            </Button>
          </div>
        </GlassCard>
      </div>

      <GlassCard className="p-6">
        <h2 className="font-display text-base font-bold text-ink-primary">
          Healthcare Privacy & Legal Documentation
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Review how encrypted medical observations, emergency contacts, and audit-logged
          patient access are safeguarded across the platform.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href="/legal/privacy">
            <Button variant="ghost" size="sm">
              Privacy & Consent Notice
            </Button>
          </Link>
          <Link href="/legal/terms">
            <Button variant="ghost" size="sm">
              Platform Terms of Service
            </Button>
          </Link>
          <Link href="/dashboard/patient/profile">
            <Button variant="secondary" size="sm">
              Edit Personal Profile
            </Button>
          </Link>
        </div>
      </GlassCard>

      <ConfirmDialog
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        onConfirm={() => {
          setLogoutOpen(false);
          void logout();
        }}
        title="Sign Out of Patient Portal?"
        description="Your active clinical portal session token will be revoked on this device."
        confirmLabel="Sign Out"
        danger
      />
    </div>
  );
}
