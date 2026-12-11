"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CalendarRange,
  Eye,
  EyeOff,
  HandHeart,
  Stethoscope,
  User,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { AuthShell } from "@/components/auth/AuthShell";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Checkbox } from "@/components/ui/SelectionControls";
import { extractApiErrorMessage } from "@/services/api-client";
import type { DemoRole } from "@/types/auth";

const DEMO_PORTAL_OPTIONS: Array<{
  role: DemoRole;
  label: string;
  icon: typeof User;
}> = [
  { role: "PATIENT", label: "Continue as Patient", icon: User },
  { role: "DOCTOR", label: "Continue as Doctor", icon: Stethoscope },
  { role: "ORGANIZER", label: "Continue as Organizer", icon: CalendarRange },
  { role: "VOLUNTEER", label: "Continue as Volunteer", icon: HandHeart },
];

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { login, demoLogin } = useAuth();
  const { pushToast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoadingRole, setDemoLoadingRole] = useState<DemoRole | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isBusy = submitting || demoLoadingRole !== null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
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
      if (authenticatedUser.must_change_password) {
        router.push("/auth/change-password");
        return;
      }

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

  const handleDemoLogin = async (role: DemoRole) => {
    if (isBusy) return;
    setErrorMsg(null);
    setDemoLoadingRole(role);
    try {
      const demoUser = await demoLogin(role);
      pushToast({
        title: `Demo Mode: ${demoUser.full_name}`,
        description: `Exploring as ${demoUser.role} (read-only demonstration)`,
        tone: "info",
      });
      router.push(demoUser.dashboard_path);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, "Demo login is unavailable right now."));
    } finally {
      setDemoLoadingRole(null);
    }
  };

  return (
    <AuthShell
      eyebrow="Member Access"
      headline="Healthcare, Connected."
      description="Role-isolated access for Patients, Doctors, Camp Organizers, Volunteers, and System Administrators."
    >
      <div className="mx-auto flex h-full max-w-md flex-col justify-center">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-brand-turquoise">
            Portal Sign In
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-forest-teal sm:text-3xl">
            Welcome back
          </h2>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Enter your registered credentials to access your healthcare portal.
          </p>
        </div>

        {errorMsg ? (
          <Alert
            variant="error"
            title="Authentication Failed"
            description={errorMsg}
            className="mt-6"
          />
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-5">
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
              className="absolute right-3 top-[31px] rounded-lg p-1.5 text-ink-muted transition hover:text-forest-teal"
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
              className="text-xs font-semibold text-brand-turquoise transition hover:text-forest-teal hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            disabled={isBusy}
            rightIcon={<ArrowRight className="h-4 w-4" />}
            className="w-full"
          >
            {submitting ? "Signing In..." : "Sign In"}
          </Button>
        </form>

        <section
          aria-labelledby="demo-explore-heading"
          className="mt-8 rounded-2xl border border-clinical-border bg-mint-surface/60 p-5"
        >
          <h3
            id="demo-explore-heading"
            className="font-display text-base font-semibold text-forest-teal"
          >
            Explore PulseCamp Health
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
            Experience the platform using demonstration accounts. No registration
            required.
          </p>
          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {DEMO_PORTAL_OPTIONS.map(({ role, label, icon: Icon }) => {
              const active = demoLoadingRole === role;
              return (
                <Button
                  key={role}
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={active}
                  disabled={isBusy}
                  leftIcon={<Icon className="h-4 w-4 text-clinical-teal" />}
                  onClick={() => void handleDemoLogin(role)}
                  className="justify-start border-clinical-border bg-white text-forest-teal hover:border-clinical-teal hover:bg-mint-surface"
                >
                  {active ? "Starting Demo..." : label}
                </Button>
              );
            })}
          </div>
        </section>

        <div className="mt-6 border-t border-clinical-border pt-6 text-center text-sm text-ink-secondary">
          New to PulseCamp Health?{" "}
          <Link
            href="/auth/register"
            className="font-semibold text-brand-turquoise transition hover:text-forest-teal hover:underline"
          >
            Create an account
          </Link>
        </div>
      </div>
    </AuthShell>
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
