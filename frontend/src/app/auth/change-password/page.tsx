"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { changePasswordRequest } from "@/services/auth.service";

const PASSWORD_RULE =
  "Use at least 8 characters with uppercase, lowercase, a digit, and a special character.";

export default function ChangePasswordPage() {
  const router = useRouter();
  const { user, loading, logout, setAuthenticatedUser } = useAuth();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/auth/login");
    }
  }, [loading, user, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!currentPassword.trim()) {
      setError("Please enter your current or temporary password.");
      return;
    }
    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/\d/.test(newPassword) ||
      !/[^A-Za-z0-9]/.test(newPassword)
    ) {
      setError(PASSWORD_RULE);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("New password must be different from your temporary password.");
      return;
    }

    setSubmitting(true);
    try {
      const tokenResp = await changePasswordRequest({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });
      setAuthenticatedUser(tokenResp.user);
      router.replace(tokenResp.user.dashboard_path);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !user) {
    return (
      <PageContainer className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-12">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Loading account security settings...
        </p>
      </PageContainer>
    );
  }

  return (
    <PageContainer className="flex min-h-[calc(100vh-8rem)] items-center justify-center py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <Badge tone="amber" label="Required Security Step" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Set your new password
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {user.must_change_password
              ? "Your administrator issued a temporary password. Create a new private password to continue to your dashboard."
              : "Update your account password."}
          </p>
        </div>

        <GlassCard className="p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            {user.must_change_password && (
              <Alert
                variant="warning"
                title="Temporary password active"
                description="You must change your temporary password before accessing your account."
              />
            )}

            {error && (
              <Alert
                variant="error"
                title="Unable to update password"
                description={error}
              />
            )}

            <Input
              label="Current / Temporary Password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e: ChangeEvent<HTMLInputElement>) =>
                setCurrentPassword(e.target.value)
              }
              required
            />

            <Input
              label="New Password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e: ChangeEvent<HTMLInputElement>) =>
                setNewPassword(e.target.value)
              }
              hint={PASSWORD_RULE}
              required
            />

            <Input
              label="Confirm New Password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e: ChangeEvent<HTMLInputElement>) =>
                setConfirmPassword(e.target.value)
              }
              required
            />

            <Button type="submit" className="w-full" loading={submitting}>
              Update Password &amp; Continue
            </Button>

            <div className="flex items-center justify-between pt-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Signed in as {user.email}</span>
              <button
                type="button"
                onClick={() => {
                  void logout().then(() => router.replace("/auth/login"));
                }}
                className="font-medium text-teal-600 hover:underline dark:text-teal-400"
              >
                Sign out
              </button>
            </div>
          </form>
        </GlassCard>
      </div>
    </PageContainer>
  );
}
