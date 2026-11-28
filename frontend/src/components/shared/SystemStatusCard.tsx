"use client";

import { Activity, Database, RefreshCw, Server } from "lucide-react";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useSystemHealth } from "@/hooks/useSystemHealth";

export function SystemStatusCard() {
  const { api, database, loading, error, refresh } = useSystemHealth();

  return (
    <GlassCard className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-2.5">
          <Activity className="h-5 w-5 text-neon-cyan" />
          <h2 className="font-display text-base font-semibold text-white">
            Live Backend &amp; Database Telemetry
          </h2>
        </div>

        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-neon-cyan/40 hover:text-neon-cyan disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Probe Services
        </button>
      </div>

      {error ? (
        <div className="mt-4 rounded-xl border border-critical-crimson/30 bg-critical-crimson/10 p-4 text-xs text-rose-200">
          <p className="font-semibold">Backend API Unreachable</p>
          <p className="mt-1 font-mono text-rose-300/90">{error}</p>
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-obsidian/70 p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Server className="h-4 w-4 text-electric-blue" />
              FastAPI Service
            </span>
            <StatusBadge
              label={loading ? "Checking" : api?.status === "ok" ? "Online" : "Offline"}
              tone={loading ? "neutral" : api?.status === "ok" ? "emerald" : "crimson"}
            />
          </div>
          <p className="mt-3 font-mono text-xs text-slate-300">
            {api
              ? `${api.service} v${api.version} (${api.environment})`
              : "Waiting for /api/health response..."}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-obsidian/70 p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Database className="h-4 w-4 text-neon-cyan" />
              Database Connection
            </span>
            <StatusBadge
              label={
                loading
                  ? "Checking"
                  : database?.connected
                    ? "Connected"
                    : database
                      ? "Disconnected"
                      : "Unknown"
              }
              tone={
                loading
                  ? "neutral"
                  : database?.connected
                    ? "emerald"
                    : database
                      ? "amber"
                      : "neutral"
              }
            />
          </div>
          <p className="mt-3 font-mono text-xs text-slate-300">
            {database
              ? `${database.dialect} · ${
                  database.latency_ms !== null
                    ? `${database.latency_ms} ms`
                    : "unreachable"
                }`
              : "Waiting for /api/health/database response..."}
          </p>
          {database && !database.connected ? (
            <p className="mt-1 text-[11px] text-amber-300/90">{database.detail}</p>
          ) : null}
        </div>
      </div>
    </GlassCard>
  );
}
