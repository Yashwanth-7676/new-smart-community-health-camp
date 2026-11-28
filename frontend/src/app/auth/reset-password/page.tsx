"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { resetPasswordRequest } from "@/services/auth.service";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { pushToast } = useToast();

  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const t = searchParams.get("token");
    if (t) setToken(t);
  }, [searchParams]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (newPassword !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPasswordRequest({
        token: token.trim(),
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      pushToast({ title: "Password Reset", description: res.message, tone: "success" });
      router.push("/auth/login");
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
          <Badge label="SET NEW PASSWORD" tone="cyan" dot />
          <h1 className="text-page-title mt-4">Choose New Password</h1>
          <p className="mt-2 text-sm text-ink-secondary">
            Resetting your password revokes all active sessions across devices.
          </p>

          {errorMsg ? (
            <Alert
              variant="error"
              title="Reset Failed"
              description={errorMsg}
              className="mt-5"
            />
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <Input
              label="Recovery Token"
              required
              placeholder="Paste token from recovery email"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
            <Input
              label="New Password"
              type="password"
              required
              placeholder="Min 8 chars, upper, lower, digit, symbol"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <Input
              label="Confirm New Password"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              leftIcon={<KeyRound className="h-4 w-4" />}
              className="w-full"
            >
              Update Password
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-ink-secondary">
            <Link href="/auth/login" className="text-neon-cyan hover:underline">
              Return to Sign In
            </Link>
          </p>
        </GlassCard>
      </PageContainer>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Spinner size="lg" />
        </div>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
