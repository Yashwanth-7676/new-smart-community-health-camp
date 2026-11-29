"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CalendarPlus,
  HeartHandshake,
  QrCode,
  Stethoscope,
  Tent,
  Users,
} from "lucide-react";
import {
  CommandCenterShell,
  type CommandCenterStatCardData,
} from "@/components/command-center";
import {
  buildCampCommandZones,
  toCampChoice,
} from "@/components/command-center/buildCampCommandZones";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { EmptyState, Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { StatCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  fetchAdminCamps,
  fetchAdminOverview,
  fetchAuditLogs,
} from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchCampOperationsList,
  fetchCampOperationsWorkspace,
  transitionCampLifecycle,
  updateCampChecklistItem,
} from "@/services/camp-operations.service";
import type { AdminOverview, AuditLogItem, HealthCampItem } from "@/types/auth";
import type {
  CampOperationItem,
  CampOperationsWorkspaceResponse,
} from "@/types/camp-operations";

export default function AdminOverviewPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recentCamps, setRecentCamps] = useState<HealthCampItem[]>([]);
  const [recentLogs, setRecentLogs] = useState<AuditLogItem[]>([]);
  const [opsCamps, setOpsCamps] = useState<CampOperationItem[]>([]);
  const [selectedCampId, setSelectedCampId] = useState<string>("");
  const [workspace, setWorkspace] = useState<CampOperationsWorkspaceResponse | null>(
    null
  );
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadWorkspace = useCallback(async (campId: string) => {
    if (!campId) {
      setWorkspace(null);
      return;
    }
    try {
      const ws = await fetchCampOperationsWorkspace(campId);
      setWorkspace(ws);
    } catch {
      setWorkspace(null);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ov, camps, logs, opsRes] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminCamps({ page: 1, page_size: 4 }),
        fetchAuditLogs({ page: 1, page_size: 5 }),
        fetchCampOperationsList({ page: 1, page_size: 10 }).catch(() => null),
      ]);
      setOverview(ov);
      setRecentCamps(camps.items);
      setRecentLogs(logs.items);

      const opsItems = opsRes?.items ?? [];
      setOpsCamps(opsItems);

      const preferredCamp =
        opsItems.find((c) => c.id === selectedCampId) ??
        opsItems.find((c) => c.lifecycle_state === "IN_PROGRESS") ??
        opsItems.find((c) => c.lifecycle_state === "REGISTRATION_OPEN") ??
        opsItems[0];

      if (preferredCamp) {
        setSelectedCampId(preferredCamp.id);
        await loadWorkspace(preferredCamp.id);
      } else {
        setWorkspace(null);
      }
    } catch (err) {
      const msg = extractApiErrorMessage(err);
      setErrorMsg(msg);
      pushToast({ title: "Overview refresh failed", description: msg, tone: "error" });
    } finally {
      setLoading(false);
    }
  }, [loadWorkspace, pushToast, selectedCampId]);

  useEffect(() => {
    void loadData();
    // Initial load triggers telemetry hydration; camp switching loads workspace independently.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectCamp = async (campId: string) => {
    setSelectedCampId(campId);
    await loadWorkspace(campId);
  };

  const activeCamp = useMemo(
    () =>
      workspace?.camp ??
      opsCamps.find((c) => c.id === selectedCampId) ??
      opsCamps[0] ??
      null,
    [opsCamps, selectedCampId, workspace]
  );

  const handleToggleRegistrationGate = useCallback(
    async (nextOpen: boolean) => {
      if (!activeCamp) return;
      const action = nextOpen ? "open_registration" : "close_registration";
      setBusyActionId("reg-gate");
      try {
        await transitionCampLifecycle(activeCamp.id, action);
        pushToast({
          title: nextOpen ? "Camp registration opened" : "Camp registration closed",
          tone: "success",
        });
        await loadData();
      } catch (err) {
        pushToast({
          title: "Cannot change registration state",
          description: extractApiErrorMessage(err),
          tone: "error",
        });
      } finally {
        setBusyActionId(null);
      }
    },
    [activeCamp, loadData, pushToast]
  );

  const handleToggleChecklist = useCallback(
    async (itemId: string, nextCompleted: boolean) => {
      if (!activeCamp) return;
      setBusyActionId(itemId);
      try {
        await updateCampChecklistItem(activeCamp.id, itemId, {
          is_completed: nextCompleted,
        });
        await loadWorkspace(activeCamp.id);
        pushToast({
          title: nextCompleted ? "Checkpoint completed" : "Checkpoint reopened",
          tone: "success",
        });
      } catch (err) {
        pushToast({
          title: "Checklist update failed",
          description: extractApiErrorMessage(err),
          tone: "error",
        });
      } finally {
        setBusyActionId(null);
      }
    },
    [activeCamp, loadWorkspace, pushToast]
  );

  const pendingTotal =
    (overview?.pending_doctors ?? 0) + (overview?.pending_organizers ?? 0);

  const zones = useMemo(
    () =>
      buildCampCommandZones({
        roleScope: "ADMIN",
        camp: activeCamp,
        workspace,
        totals: {
          totalCamps: overview?.total_camps ?? 0,
          ongoingCamps: overview?.ongoing_camps ?? 0,
          upcomingCamps: overview?.upcoming_camps ?? 0,
          primaryPopulationLabel: "Registered Patients",
          primaryPopulationValue: overview?.total_patients ?? 0,
          doctorsCount: overview?.verified_doctors ?? 0,
          pendingDoctorsCount: overview?.pending_doctors ?? 0,
          volunteersCount: overview?.active_volunteers ?? 0,
          appointmentsOrPendingCount: overview?.total_appointments ?? 0,
          appointmentsOrPendingLabel: "Total Appointments",
        },
        busyActionId,
        onToggleRegistrationGate: handleToggleRegistrationGate,
        onToggleChecklistItem: handleToggleChecklist,
      }),
    [
      activeCamp,
      busyActionId,
      handleToggleChecklist,
      handleToggleRegistrationGate,
      overview,
      workspace,
    ]
  );

  const floatingStats: CommandCenterStatCardData[] = useMemo(
    () => [
      {
        id: "stat-patients",
        label: "Patients",
        value: String(overview?.total_patients ?? 0),
        statusLabel: "Registered",
        tone: "cyan",
        zoneId: "overview",
        icon: <Users className="h-3.5 w-3.5" />,
      },
      {
        id: "stat-checkin",
        label: "Camp Enrollment",
        value: activeCamp
          ? `${activeCamp.registered_count}/${activeCamp.max_capacity}`
          : String(overview?.total_camps ?? 0),
        statusLabel: activeCamp ? `${activeCamp.attended_count} Checked In` : "Camps",
        tone: "emerald",
        zoneId: "registration",
        icon: <QrCode className="h-3.5 w-3.5" />,
      },
      {
        id: "stat-doctors",
        label: "Doctors",
        value: String(overview?.verified_doctors ?? 0),
        statusLabel:
          (overview?.pending_doctors ?? 0) > 0
            ? `${overview?.pending_doctors} Pending`
            : "Verified",
        tone: (overview?.pending_doctors ?? 0) > 0 ? "amber" : "blue",
        zoneId: "consultation",
        icon: <Stethoscope className="h-3.5 w-3.5" />,
      },
      {
        id: "stat-volunteers",
        label: "Volunteers",
        value: String(overview?.active_volunteers ?? 0),
        statusLabel: `${overview?.total_appointments ?? 0} Appts`,
        tone: "cyan",
        zoneId: "waiting",
        icon: <HeartHandshake className="h-3.5 w-3.5" />,
      },
    ],
    [activeCamp, overview]
  );

  return (
    <CommandCenterShell
      badgeLabel="REAL-TIME DATABASE TELEMETRY"
      badgeTone="violet"
      roleAccent="violet"
      title="Camp Command Center"
      subtitle="Inspect camp zones, verify clinician readiness, and monitor real-time operations across all community venues."
      loading={loading}
      hasData={Boolean(overview)}
      errorMsg={errorMsg}
      onRefresh={() => void loadData()}
      camps={opsCamps.map(toCampChoice)}
      selectedCampId={activeCamp?.id}
      onSelectCamp={(id) => void handleSelectCamp(id)}
      zones={zones}
      floatingStats={floatingStats}
      topAlert={
        pendingTotal > 0 ? (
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
        ) : null
      }
    >
      {/* Flat Glass KPI Summary Row */}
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
            supportingText="Patient accounts recorded in database"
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

      {/* Flat Operational Lists & Audit Activity */}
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
    </CommandCenterShell>
  );
}
