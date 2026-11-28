"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CalendarPlus,
  HeartHandshake,
  RefreshCw,
  Stethoscope,
  Tent,
  Users,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { EmptyState, Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  fetchAdminCamps,
  fetchAdminOverview,
  fetchAuditLogs,
} from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type { AdminOverview, AuditLogItem, HealthCampItem } from "@/types/auth";

export default function AdminOverviewPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recentCamps, setRecentCamps] = useState<HealthCampItem[]>([]);
  const [recentLogs, setRecentLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ov, camps, logs] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminCamps({ page: 1, page_size: 4 }),
        fetchAuditLogs({ page: 1, page_size: 5 }),
      ]);
      setOverview(ov);
      setRecentCamps(camps.items);
      setRecentLogs(logs.items);
    } catch (err) {
      const msg = extractApiErrorMessage(err);
      setErrorMsg(msg);
      pushToast({ title: "Overview refresh failed", description: msg, tone: "error" });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const pendingTotal =
    (overview?.pending_doctors ?? 0) + (overview?.pending_organizers ?? 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge label="REAL-TIME DATABASE TELEMETRY" tone="cyan" dot />
          <h1 className="text-page-title mt-2">Command Center Overview</h1>
        </div>
        <Button
          size="sm"
          variant="outline"
          loading={loading}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          onClick={() => void loadData()}
        >
          Refresh Telemetry
        </Button>
      </div>

      {errorMsg ? (
        <Alert variant="error" title="Database Query Error" description={errorMsg} />
      ) : null}

      {pendingTotal > 0 ? (
        <Alert
          variant="warning"
          title={`${pendingTotal} Credential Application${pendingTotal > 1 ? "s" : ""} Awaiting Review`}
          description={`${overview?.pending_doctors ?? 0} pending doctor(s) and ${overview?.pending_organizers ?? 0} pending organizer(s).`}
          action={
            <Link
              href="/dashboard/admin/medical-operations"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-triage-amber/40 bg-triage-amber/15 px-3 text-xs font-semibold text-amber-200 transition hover:bg-triage-amber/25"
            >
              <span>Open Approval Center</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />
      ) : null}

      {/* 6 Required KPI Cards */}
      {loading && !overview ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <GlassCard key={i} className="space-y-3 p-5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-3 w-48" />
            </GlassCard>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            label="Total Registered Patients"
            value={String(overview?.total_patients ?? 0)}
            icon={<Users className="h-4 w-4" />}
            supportingText="Patient accounts recorded in PostgreSQL/DB"
          />
          <StatCard
            label="Total Verified Doctors"
            value={String(overview?.verified_doctors ?? 0)}
            icon={<Stethoscope className="h-4 w-4" />}
            supportingText={`${overview?.pending_doctors ?? 0} awaiting license verification`}
          />
          <StatCard
            label="Total Health Camps"
            value={String(overview?.total_camps ?? 0)}
            icon={<Tent className="h-4 w-4" />}
            supportingText={`${overview?.ongoing_camps ?? 0} currently ongoing`}
          />
          <StatCard
            label="Upcoming Health Camps"
            value={String(overview?.upcoming_camps ?? 0)}
            icon={<CalendarPlus className="h-4 w-4" />}
            supportingText="Scheduled community outreach camps"
          />
          <StatCard
            label="Total Appointments"
            value={String(overview?.total_appointments ?? 0)}
            icon={<CalendarClock className="h-4 w-4" />}
            supportingText="Registered camp appointment slots"
          />
          <StatCard
            label="Active Volunteers"
            value={String(overview?.active_volunteers ?? 0)}
            icon={<HeartHandshake className="h-4 w-4" />}
            supportingText="Verified active camp support volunteers"
          />
        </div>
      )}

      {/* Operational Panels */}
      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-section-title">Recent Health Camps</h2>
            <Link
              href="/dashboard/admin/camps"
              className="text-xs font-semibold text-neon-cyan hover:underline"
            >
              Manage Camps
            </Link>
          </div>
          {recentCamps.length === 0 ? (
            <EmptyState
              icon={<Tent className="h-5 w-5" />}
              title="No Health Camps Created"
              description="Create your first health camp and venue to start coordinating community care."
              action={
                <Link
                  href="/dashboard/admin/camps?create=1"
                  className="inline-flex h-9 items-center rounded-lg border border-neon-cyan/40 bg-electric-blue px-3.5 text-xs font-semibold text-white"
                >
                  Create Health Camp
                </Link>
              }
            />
          ) : (
            <div className="space-y-2.5">
              {recentCamps.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-obsidian/70 p-3.5"
                >
                  <div>
                    <p className="text-sm font-semibold text-ink-primary">{c.title}</p>
                    <p className="text-xs text-ink-secondary">
                      {c.location_name} · {c.city}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-ink-muted">
                      {c.registrations_count}/{c.max_capacity}
                    </span>
                    <Badge label={c.status} tone="cyan" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-section-title">Recent Audit Activity</h2>
            <Link
              href="/dashboard/admin/activity-logs"
              className="text-xs font-semibold text-neon-cyan hover:underline"
            >
              Full Audit Log
            </Link>
          </div>
          {recentLogs.length === 0 ? (
            <EmptyState
              icon={<Activity className="h-5 w-5" />}
              title="No Audit Events Yet"
              description="Administrative and authentication actions appear here automatically."
            />
          ) : (
            <div className="space-y-2.5">
              {recentLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/70 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-semibold text-neon-cyan">
                      {log.action}
                    </p>
                    <p className="truncate text-xs text-ink-secondary">
                      {log.actor_role ?? "SYSTEM"} · {log.detail ?? log.resource_type}
                    </p>
                  </div>
                  <Badge
                    label={log.outcome}
                    tone={log.outcome === "SUCCESS" ? "emerald" : "crimson"}
                  />
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>
    </div>
  );
}
