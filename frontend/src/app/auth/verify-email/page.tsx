"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, MailCheck } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { resendVerificationRequest, verifyEmailRequest } from "@/services/auth.service";
import type { AuthUser } from "@/types/auth";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [verifiedUser, setVerifiedUser] = useState<AuthUser | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runVerification = useCallback(async (rawToken: string) => {
    setVerifying(true);
    setErrorMsg(null);
    try {
      const user = await verifyEmailRequest(rawToken.trim());
      setVerifiedUser(user);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err));
    } finally {
      setVerifying(false);
    }
  }, []);

  useEffect(() => {
    const emailParam = searchParams.get("email");
    if (emailParam) setEmail(emailParam);
    const tokenParam = searchParams.get("token");
    if (tokenParam) {
      setToken(tokenParam);
      void runVerification(tokenParam);
    }
  }, [searchParams, runVerification]);

  const handleManualVerify = async (e: FormEvent) => {
    e.preventDefault();
    if (!token.trim()) return;
    await runVerification(token);
  };

  const handleResend = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setResending(true);
    setErrorMsg(null);
    try {
      const res = await resendVerificationRequest(email.trim());
      setStatusMsg(res.message);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <main className="py-14">
      <PageContainer className="max-w-lg">
        <GlassCard variant="floating" className="space-y-6 p-8">
          <div>
            <Badge label="EMAIL VERIFICATION" tone="cyan" dot />
            <h1 className="text-page-title mt-4">Verify Your Email Address</h1>
            <p className="mt-2 text-sm text-ink-secondary">
              Confirming your email activates Patient and Volunteer accounts, and advances
              Doctor and Organizer applications to administrator review.
            </p>
          </div>

          {verifying ? (
            <div className="flex items-center gap-3 rounded-xl border border-neon-cyan/25 bg-obsidian/70 p-4 text-sm text-neon-cyan">
              <Spinner size="sm" />
              <span>Verifying token...</span>
            </div>
          ) : null}

          {verifiedUser ? (
            <Alert
              variant="success"
              title="Email Address Verified"
              description={
                verifiedUser.account_status === "PENDING_APPROVAL"
                  ? "Your email is verified. Your Doctor/Organizer credentials are now awaiting Administrator approval."
                  : "Your account is active and ready for sign in."
              }
              action={
                <Link
                  href="/auth/login"
                  className="inline-flex h-9 items-center rounded-lg border border-neon-cyan/40 bg-electric-blue px-3.5 text-xs font-semibold text-white"
                >
                  Continue to Login
                </Link>
              }
            />
          ) : null}

          {statusMsg ? (
            <Alert
              variant="info"
              title="Verification Link Sent"
              description={statusMsg}
            />
          ) : null}

          {errorMsg ? (
            <Alert variant="error" title="Verification Failed" description={errorMsg} />
          ) : null}

          {!verifiedUser ? (
            <>
              <form onSubmit={(e) => void handleManualVerify(e)} className="space-y-3">
                <Input
                  label="Verification Token"
                  placeholder="Paste verification token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
                <Button
                  type="submit"
                  variant="primary"
                  loading={verifying}
                  leftIcon={<CheckCircle2 className="h-4 w-4" />}
                  className="w-full"
                >
                  Verify Email
                </Button>
              </form>

              <form
                onSubmit={(e) => void handleResend(e)}
                className="space-y-3 border-t border-white/10 pt-5"
              >
                <Input
                  label="Need a new verification link?"
                  type="email"
                  placeholder="your.email@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button
                  type="submit"
                  variant="outline"
                  loading={resending}
                  leftIcon={<MailCheck className="h-4 w-4" />}
                  className="w-full"
                >
                  Resend Verification Email
                </Button>
              </form>
            </>
          ) : null}
        </GlassCard>
      </PageContainer>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Spinner size="lg" />
        </div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
