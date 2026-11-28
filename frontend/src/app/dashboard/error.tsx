"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";

export default function DashboardErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      role="alert"
      className="mx-auto my-12 max-w-xl rounded-2xl border border-critical-crimson/35 bg-surface p-8 text-center shadow-card"
    >
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-critical-crimson/15 text-critical-crimson">
        <AlertTriangle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="font-display text-xl font-bold text-ink-primary">
        Dashboard Section Interrupted
      </h1>
      <p className="mt-2 text-sm text-ink-secondary">
        This workspace encountered an unexpected client error. Reloading this section will
        restore your active session safely.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <Button
          onClick={reset}
          leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
        >
          Reload Workspace
        </Button>
        <Link
          href="/dashboard"
          className="glass-control inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium text-ink-primary transition hover:border-neon-cyan/50"
        >
          Portal Home
        </Link>
      </div>
    </div>
  );
}
