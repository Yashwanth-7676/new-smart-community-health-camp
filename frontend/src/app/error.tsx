"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/Button";

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    void error;
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-6 py-16 text-center">
      <div className="glass-card w-full space-y-4 rounded-2xl border border-critical-crimson/35 p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-critical-crimson/15 text-critical-crimson">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-section-title">Unable to render this view cleanly</h1>
        <p className="text-sm text-ink-secondary">
          A temporary application error occurred. No private medical data was exposed. You
          can retry or return to a safe portal route.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button
            onClick={reset}
            leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
          >
            Try Again
          </Button>
          <Link
            href="/"
            className="glass-control inline-flex h-10 items-center rounded-xl px-4 text-sm font-medium text-ink-primary transition hover:border-neon-cyan/50 hover:text-neon-cyan"
          >
            Return Home
          </Link>
        </div>
      </div>
    </main>
  );
}
