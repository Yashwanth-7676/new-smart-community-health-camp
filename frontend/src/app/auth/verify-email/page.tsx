"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, MailCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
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
    <AuthShell
      eyebrow="Email Verification"
      headline="Confirm Your Account"
      description="Confirming your email activates Patient and Volunteer accounts and advances Doctor and Organizer applications to administrator review."
    >
      <div className="mx-auto flex h-full max-w-md flex-col justify-center space-y-6">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-brand-turquoise">
            Email Verification
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-forest-teal">
            Verify Your Email Address
          </h2>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Confirming your email activates Patient and Volunteer accounts, and advances
            Doctor and Organizer applications to administrator review.
          </p>
        </div>

        {verifying ? (
          <div className="flex items-center gap-3 rounded-xl border border-clinical-border bg-mint-surface p-4 text-sm font-medium text-forest-teal">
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
                className="inline-flex h-9 items-center rounded-lg bg-forest-teal px-3.5 text-xs font-semibold text-white transition hover:bg-clinical-teal"
              >
                Continue to Login
              </Link>
            }
          />
        ) : null}

        {statusMsg ? (
          <Alert variant="info" title="Verification Link Sent" description={statusMsg} />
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
              className="space-y-3 border-t border-clinical-border pt-5"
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
      </div>
    </AuthShell>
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
