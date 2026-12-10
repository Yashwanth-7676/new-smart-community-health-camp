"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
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
    <AuthShell
      eyebrow="Password Reset"
      headline="Securely Restore Access"
      description="Resetting your password revokes all active sessions across devices to keep your clinical records protected."
    >
      <div className="mx-auto flex h-full max-w-md flex-col justify-center space-y-6">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-brand-turquoise">
            Set New Password
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-forest-teal">
            Choose New Password
          </h2>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Resetting your password revokes all active sessions across devices.
          </p>
        </div>

        {errorMsg ? (
          <Alert variant="error" title="Reset Failed" description={errorMsg} />
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <Input
            label="Recovery Token"
            required
            placeholder="Paste recovery token"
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
            size="lg"
            loading={submitting}
            leftIcon={<KeyRound className="h-4 w-4" />}
            className="w-full"
          >
            Update Password
          </Button>
        </form>

        <p className="border-t border-clinical-border pt-5 text-center text-xs text-ink-secondary">
          <Link
            href="/auth/login"
            className="font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
          >
            Return to Sign In
          </Link>
        </p>
      </div>
    </AuthShell>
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
