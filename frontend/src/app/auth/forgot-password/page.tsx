"use client";

import Link from "next/link";
import { ArrowLeft, KeyRound, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { PageContainer } from "@/components/layout/PageContainer";
import { GlassCard } from "@/components/ui/GlassCard";

export default function ForgotPasswordPage() {
  return (
    <PageContainer className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-12">
      <div className="w-full max-w-lg space-y-6">
        <div className="space-y-2 text-center">
          <Badge tone="cyan" label="Admin-Assisted Password Recovery" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Contact your system administrator
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Automated email password recovery is disabled. Authorized administrators issue
            a secure one-time temporary password for your account.
          </p>
        </div>

        <GlassCard className="space-y-5 p-6">
          <Alert
            variant="info"
            title="How to recover your account"
            description="Please contact your camp or system administrator to request a password reset. For your security, self-service email reset links are not used."
          />

          <div className="space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/5">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-teal-500/15 p-2 text-teal-600 dark:text-teal-300">
                <KeyRound className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  1. Request a one-time temporary password
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  The administrator verifies your identity and generates a single-use
                  temporary password from Admin User Management.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-teal-500/15 p-2 text-teal-600 dark:text-teal-300">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  2. Sign in and set a new password immediately
                </p>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  Upon signing in with the temporary password, you will be prompted to
                  create a new private password before accessing your dashboard.
                </p>
              </div>
            </div>
          </div>

          <Link
            href="/auth/login"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to Sign In
          </Link>
        </GlassCard>
      </div>
    </PageContainer>
  );
}
