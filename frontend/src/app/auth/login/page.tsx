"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { Activity, ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { Scene3DShell } from "@/components/3d/Scene3DShell";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { Checkbox } from "@/components/ui/SelectionControls";
import { fadeSlideUp } from "@/lib/animation/motion";
import { extractApiErrorMessage } from "@/services/api-client";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login } = useAuth();
  const { pushToast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg("Please enter your email address and password.");
      return;
    }

    setSubmitting(true);
    try {
      const authenticatedUser = await login(email.trim(), password, rememberMe);
      pushToast({
        title: `Welcome back, ${authenticatedUser.full_name}`,
        description: `Signed in as ${authenticatedUser.role}`,
        tone: "success",
      });
      const nextParam = searchParams.get("next");
      const target =
        authenticatedUser.account_status === "ACTIVE" &&
        nextParam &&
        nextParam.startsWith("/dashboard")
          ? nextParam
          : authenticatedUser.dashboard_path;
      router.push(target);
    } catch (err) {
      setErrorMsg(
        extractApiErrorMessage(err, "Unable to sign in. Please check your credentials.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="relative min-h-[calc(100vh-5rem)] overflow-hidden py-12 sm:py-16">
      <div className="pointer-events-none fixed inset-0 -z-10 opacity-75">
        <Scene3DShell scene="auth" decorative className="h-full w-full" />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(255,176,32,0.12),transparent_48%),radial-gradient(circle_at_82%_25%,rgba(139,92,246,0.15),transparent_52%)]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-midnight/60 via-midnight/75 to-midnight/92 backdrop-blur-[2px]"
        />
      </div>
      <PageContainer className="relative z-10">
        <motion.div
          initial="hidden"
          animate="visible"
          variants={fadeSlideUp}
          className="mx-auto grid max-w-5xl items-stretch gap-6 lg:grid-cols-12"
        >
          {/* Left Medical Visual & Security Context */}
          <GlassCard
            variant="floating"
            className="relative hidden flex-col justify-between overflow-hidden p-8 lg:col-span-5 lg:flex"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-accent-violet/20 blur-3xl"
            />
            <div className="space-y-4">
              <Badge label="RBAC PROTECTED PORTAL" tone="violet" dot />
              <h1 className="text-page-title bg-gradient-to-r from-ink-primary via-neon-cyan to-accent-violet bg-clip-text text-transparent">
                Secure Healthcare Access Portal
              </h1>
              <p className="text-sm leading-relaxed text-ink-secondary">
                Role-isolated workspace routing for Patients, Doctors, Organizers,
                Volunteers, and System Administrators.
              </p>
            </div>

            <div className="my-6 rounded-2xl border border-neon-cyan/20 bg-obsidian/75 p-5">
              <div className="flex items-center gap-3 text-neon-cyan">
                <Activity className="h-5 w-5" />
                <span className="font-mono text-xs uppercase tracking-wider">
                  Clinical Security Controls
                </span>
              </div>
              <ul className="mt-4 space-y-2.5 text-xs text-ink-secondary">
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-clinical-emerald" />
                  Argon2id password verification &amp; lockout protection
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-clinical-emerald" />
                  HttpOnly rotating refresh cookies &amp; CSRF guards
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-clinical-emerald" />
                  Credential verification before clinical record access
                </li>
              </ul>
            </div>

            <p className="font-mono text-[11px] text-ink-muted">
              All sensitive authentication actions are audit-logged.
            </p>
          </GlassCard>

          {/* Right Glass Login Panel */}
          <GlassCard variant="floating" className="p-7 sm:p-10 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-neon-cyan/30 bg-neon-cyan/10 text-neon-cyan">
                  <Lock className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-display text-xl font-bold text-ink-primary sm:text-2xl">
                    Sign in to PulseCamp
                  </h2>
                  <p className="text-xs text-ink-secondary">
                    Enter your registered credentials to access your role portal.
                  </p>
                </div>
              </div>
            </div>

            {errorMsg ? (
              <Alert
                variant="error"
                title="Authentication Failed"
                description={errorMsg}
                className="mt-5"
              />
            ) : null}

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
              <Input
                label="Email Address"
                type="email"
                autoComplete="email"
                required
                placeholder="name@organization.org"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />

              <div className="relative">
                <Input
                  label="Password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-[31px] rounded-lg p-1.5 text-ink-muted transition hover:text-neon-cyan"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <Checkbox
                  label="Remember me for 30 days"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <Link
                  href="/auth/forgot-password"
                  className="text-xs font-semibold text-neon-cyan transition hover:underline"
                >
                  Forgot password?
                </Link>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={submitting}
                rightIcon={<ArrowRight className="h-4 w-4" />}
                className="w-full"
              >
                {submitting ? "Signing In..." : "Sign In"}
              </Button>
            </form>

            <div className="mt-6 border-t border-white/10 pt-5 text-center text-sm text-ink-secondary">
              New to PulseCamp Health?{" "}
              <Link
                href="/auth/register"
                className="font-semibold text-neon-cyan transition hover:underline"
              >
                Create an account
              </Link>
            </div>
          </GlassCard>
        </motion.div>
      </PageContainer>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-20">
          <Spinner size="lg" />
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
