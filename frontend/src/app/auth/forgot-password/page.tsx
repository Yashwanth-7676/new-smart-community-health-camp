"use client";

import Link from "next/link";
import { ArrowLeft, KeyRound, ShieldCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Alert } from "@/components/feedback/Alert";

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      eyebrow="Account Recovery"
      headline="Admin-Assisted Password Recovery"
      description="For clinic and patient security, automated email reset links are disabled. Authorized administrators issue a single-use temporary password."
    >
      <div className="mx-auto flex h-full max-w-md flex-col justify-center space-y-6">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-brand-turquoise">
            Admin-Assisted Recovery
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-forest-teal">
            Contact your system administrator
          </h2>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Automated email password recovery is disabled. Authorized administrators issue
            a secure one-time temporary password for your account.
          </p>
        </div>

        <Alert
          variant="info"
          title="How to recover your account"
          description="Please contact your camp or system administrator to request a password reset. For your security, self-service email reset links are not used."
        />

        <div className="space-y-3 rounded-xl border border-clinical-border bg-soft-bg p-4">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-mint-surface text-clinical-teal">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-forest-teal">
                1. Request a one-time temporary password
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                The administrator verifies your identity and generates a single-use
                temporary password from Admin User Management.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-mint-surface text-clinical-teal">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-forest-teal">
                2. Sign in and set a new password immediately
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">
                Upon signing in with the temporary password, you will be prompted to
                create a new private password before accessing your dashboard.
              </p>
            </div>
          </div>
        </div>

        <Link
          href="/auth/login"
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-forest-teal px-4 text-sm font-semibold text-white shadow-teal-sm transition hover:bg-clinical-teal"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Return to Sign In</span>
        </Link>
      </div>
    </AuthShell>
  );
}
