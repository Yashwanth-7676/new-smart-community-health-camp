"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { forgotPasswordRequest } from "@/services/auth.service";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await forgotPasswordRequest(email.trim());
      setSentMessage(res.message);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="py-14">
      <PageContainer className="max-w-md">
        <GlassCard variant="floating" className="p-8">
          <Badge label="PASSWORD RECOVERY" tone="cyan" dot />
          <h1 className="text-page-title mt-4">Reset Your Password</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Enter your account email. If an account exists, we will send a time-limited
            recovery link.
          </p>

          {sentMessage ? (
            <Alert
              variant="success"
              title="Recovery Request Processed"
              description={sentMessage}
              className="mt-5"
            />
          ) : null}

          {errorMsg ? (
            <Alert
              variant="error"
              title="Request Failed"
              description={errorMsg}
              className="mt-5"
            />
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <Input
              label="Account Email"
              type="email"
              required
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              leftIcon={<MailCheck className="h-4 w-4" />}
              className="w-full"
            >
              Send Recovery Link
            </Button>
          </form>

          <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-xs">
            <Link
              href="/auth/login"
              className="inline-flex items-center gap-1.5 text-ink-secondary hover:text-neon-cyan"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Login
            </Link>
            <Link href="/auth/reset-password" className="text-neon-cyan hover:underline">
              Have a reset token?
            </Link>
          </div>
        </GlassCard>
      </PageContainer>
    </main>
  );
}
