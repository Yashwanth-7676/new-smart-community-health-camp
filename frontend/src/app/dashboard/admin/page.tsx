"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BarChart3,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Clock,
  HeartHandshake,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  Tent,
  Users,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "@/components/auth/AuthContext";
import {
  CommandCenterShell,
  type CommandCenterStatCardData,
} from "@/components/command-center";
import {
  buildCampCommandZones,
  toCampChoice,
} from "@/components/command-center/buildCampCommandZones";
import { Badge } from "@/components/data-display/Badge";
import { ChartContainer } from "@/components/data-display/ChartContainer";
import { Alert } from "@/components/feedback/Alert";
import { EmptyState, Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  decideDoctorVerification,
  decideOrganizerApproval,
  fetchAdminCamps,
  fetchAdminOverview,
  fetchAuditLogs,
  fetchPendingDoctors,
  fetchPendingOrganizers,
} from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchCampOperationsList,
  fetchCampOperationsWorkspace,
  transitionCampLifecycle,
  updateCampChecklistItem,
} from "@/services/camp-operations.service";
import type {
  AdminOverview,
  AuditLogItem,
  HealthCampItem,
  PendingDoctorItem,
  PendingOrganizerItem,
} from "@/types/auth";
import type {
  CampOperationItem,
  CampOperationsWorkspaceResponse,
} from "@/types/camp-operations";

export default function AdminOverviewPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [recentCamps, setRecentCamps] = useState<HealthCampItem[]>([]);
  const [recentLogs, setRecentLogs] = useState<AuditLogItem[]>([]);
  const [pendingDoctors, setPendingDoctors] = useState<PendingDoctorItem[]>([]);
  const [pendingOrganizers, setPendingOrganizers] = useState<PendingOrganizerItem[]>([]);
  const [opsCamps, setOpsCamps] = useState<CampOperationItem[]>([]);
  const [selectedCampId, setSelectedCampId] = useState<string>("");
  const [workspace, setWorkspace] = useState<CampOperationsWorkspaceResponse | null>(
    null
  );
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const todayFormatted = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      }).format(new Date()),
    []
  );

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
      const [ov, camps, logs, opsRes, pDocs, pOrgs] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminCamps({ page: 1, page_size: 4 }),
        fetchAuditLogs({ page: 1, page_size: 5 }),
        fetchCampOperationsList({ page: 1, page_size: 10 }).catch(() => null),
        fetchPendingDoctors().catch(() => [] as PendingDoctorItem[]),
        fetchPendingOrganizers().catch(() => [] as PendingOrganizerItem[]),
      ]);
      setOverview(ov);
      setRecentCamps(camps.items);
      setRecentLogs(logs.items);
      setPendingDoctors(pDocs);
      setPendingOrganizers(pOrgs);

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

  const handleDoctorDecision = async (
    doctorUserId: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    setApprovalBusyId(doctorUserId);
    try {
      await decideDoctorVerification(doctorUserId, decision);
      pushToast({
        title: `Doctor ${decision.toLowerCase()}`,
        tone: decision === "APPROVED" ? "success" : "info",
      });
      await loadData();
    } catch (err) {
      pushToast({
        title: "Doctor review failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setApprovalBusyId(null);
    }
  };

  const handleOrganizerDecision = async (
    organizerUserId: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    setApprovalBusyId(organizerUserId);
    try {
      await decideOrganizerApproval(organizerUserId, decision);
      pushToast({
        title: `Organizer ${decision.toLowerCase()}`,
        tone: decision === "APPROVED" ? "success" : "info",
      });
      await loadData();
    } catch (err) {
      pushToast({
        title: "Organizer review failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setApprovalBusyId(null);
    }
  };

  const pendingTotal =
    (overview?.pending_doctors ?? 0) + (overview?.pending_organizers ?? 0);

  const operationsChartData = useMemo(
    () => [
      { name: "Patients", count: overview?.total_patients ?? 0 },
      { name: "Verified Doctors", count: overview?.verified_doctors ?? 0 },
      { name: "Volunteers", count: overview?.active_volunteers ?? 0 },
      { name: "Health Camps", count: overview?.total_camps ?? 0 },
      { name: "Appointments", count: overview?.total_appointments ?? 0 },
    ],
    [overview]
  );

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
    <div className="space-y-6">
      {/* 1. Welcome Header & Quick Actions */}
      <section className="rounded-2xl border border-clinical-border bg-white p-6 shadow-teal-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge label="ADMINISTRATION" tone="cyan" dot />
              <span className="font-mono text-xs text-ink-muted">{todayFormatted}</span>
            </div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-forest-teal sm:text-3xl">
              Welcome back, {user?.full_name ?? "Administrator"}
            </h1>
            <p className="text-sm text-ink-secondary">
              Monitor live camp operations, verify medical and organizer credentials, and
              review platform activity across all communities.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/dashboard/admin/camps?create=1"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-forest-teal px-4 text-xs font-semibold text-white shadow-teal-sm transition hover:bg-clinical-teal sm:text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create Health Camp</span>
            </Link>
            <Link
              href="/dashboard/admin/medical-operations"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-clinical-border bg-white px-4 text-xs font-semibold text-forest-teal transition hover:border-brand-turquoise hover:bg-mint-surface sm:text-sm"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Approval Center</span>
            </Link>
            <Link
              href="/dashboard/admin/analytics"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-clinical-border bg-white px-4 text-xs font-semibold text-forest-teal transition hover:border-brand-turquoise hover:bg-mint-surface sm:text-sm"
            >
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              <span>Analytics</span>
            </Link>
            <Button
              variant="outline"
              size="md"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => void loadData()}
              loading={loading}
            >
              Refresh
            </Button>
          </div>
        </div>
      </section>

      {/* Pending Review Alert */}
      {pendingTotal > 0 ? (
        <Alert
          variant="warning"
          title={`${pendingTotal} Credential Application${pendingTotal > 1 ? "s" : ""} Awaiting Review`}
          description={`${overview?.pending_doctors ?? 0} pending doctor(s) and ${overview?.pending_organizers ?? 0} pending organizer(s).`}
          action={
            <Link
              href="/dashboard/admin/medical-operations"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-800 px-3.5 text-xs font-semibold text-white transition hover:bg-amber-900"
            >
              <span>Open Approval Center</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          }
        />
      ) : null}

      {/* 2. Key Performance Indicators */}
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
            label="Verified Doctors"
            value={String(overview?.verified_doctors ?? 0)}
            delta={
              (overview?.pending_doctors ?? 0) > 0
                ? `${overview?.pending_doctors} Pending`
                : "Up to date"
            }
            deltaTone={(overview?.pending_doctors ?? 0) > 0 ? "amber" : "mint"}
            icon={<Stethoscope className="h-4 w-4" />}
            supportingText={`${overview?.pending_doctors ?? 0} awaiting license verification`}
          />
          <StatCard
            label="Pending Organizers & Active Users"
            value={String(overview?.pending_organizers ?? 0)}
            delta={`${overview?.active_users ?? 0} Active`}
            deltaTone={(overview?.pending_organizers ?? 0) > 0 ? "amber" : "cyan"}
            icon={<ShieldCheck className="h-4 w-4" />}
            supportingText={`${overview?.total_users ?? 0} total accounts across all roles`}
          />
          <StatCard
            label="Total Health Camps"
            value={String(overview?.total_camps ?? 0)}
            delta={`${overview?.ongoing_camps ?? 0} Ongoing`}
            deltaTone="mint"
            icon={<Tent className="h-4 w-4" />}
            supportingText={`${overview?.upcoming_camps ?? 0} upcoming scheduled camps`}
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
            delta={`${overview?.upcoming_camps ?? 0} Upcoming Camps`}
            deltaTone="cyan"
            icon={<CalendarPlus className="h-4 w-4" />}
            supportingText="Verified active camp support volunteers"
          />
        </div>
      )}

      {/* 3. Operations Overview Chart + Camp Command Center */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="xl:col-span-5">
          <ChartContainer
            title="Platform Resource & Activity Breakdown"
            subtitle="Live counts synced from PostgreSQL overview telemetry"
            className="h-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={operationsChartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE6E3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: "#46605B", fontSize: 11 }}
                  axisLine={{ stroke: "#DCE6E3" }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "#46605B", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: "#EEF6F4" }}
                  contentStyle={{
                    backgroundColor: "#FFFFFF",
                    borderColor: "#DCE6E3",
                    borderRadius: "0.75rem",
                    color: "#0F2421",
                    fontSize: "12px",
                  }}
                />
                <Bar
                  dataKey="count"
                  name="Total Count"
                  fill="#0D9488"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </ChartContainer>
        </div>

        {/* 4. Pending Approvals Queue */}
        <GlassCard className="space-y-4 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-clinical-border pb-3">
            <div>
              <h2 className="text-section-title text-forest-teal">Pending Approvals</h2>
              <p className="text-xs text-ink-secondary">
                Doctor license verifications and organizer registration requests
              </p>
            </div>
            <Link
              href="/dashboard/admin/medical-operations"
              className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
            >
              Open Full Queue
            </Link>
          </div>

          {pendingDoctors.length === 0 && pendingOrganizers.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-5 w-5" />}
              title="All Applications Reviewed"
              description="There are no pending doctor or organizer credential requests at this time."
            />
          ) : (
            <div className="space-y-2.5">
              {pendingDoctors.slice(0, 3).map((doc) => (
                <div
                  key={doc.user_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-clinical-border bg-soft-bg p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge label="DOCTOR" tone="cyan" />
                      <p className="truncate text-sm font-semibold text-forest-teal">
                        {doc.full_name}
                      </p>
                    </div>
                    <p className="mt-1 truncate text-xs text-ink-secondary">
                      {doc.specialization} · License: {doc.license_number}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      loading={approvalBusyId === doc.user_id}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      onClick={() => void handleDoctorDecision(doc.user_id, "APPROVED")}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={approvalBusyId === doc.user_id}
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      onClick={() => void handleDoctorDecision(doc.user_id, "REJECTED")}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              ))}

              {pendingOrganizers.slice(0, 3).map((org) => (
                <div
                  key={org.user_id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-clinical-border bg-soft-bg p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge label="ORGANIZER" tone="amber" />
                      <p className="truncate text-sm font-semibold text-forest-teal">
                        {org.full_name}
                      </p>
                    </div>
                    <p className="mt-1 truncate text-xs text-ink-secondary">
                      {org.organization_name}
                      {org.organization_type ? ` · ${org.organization_type}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      loading={approvalBusyId === org.user_id}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      onClick={() =>
                        void handleOrganizerDecision(org.user_id, "APPROVED")
                      }
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      loading={approvalBusyId === org.user_id}
                      leftIcon={<XCircle className="h-3.5 w-3.5" />}
                      onClick={() =>
                        void handleOrganizerDecision(org.user_id, "REJECTED")
                      }
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      {/* 5. Camp Command Center & Interactive Operations */}
      <CommandCenterShell
        badgeLabel="REAL-TIME DATABASE TELEMETRY"
        badgeTone="cyan"
        roleAccent="cyan"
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
      >
        {/* 6. Recent Health Camps & Recent Audit Activity */}
        <div className="grid gap-6 lg:grid-cols-2">
          <GlassCard className="space-y-4">
            <div className="flex items-center justify-between border-b border-clinical-border pb-3">
              <h2 className="text-section-title text-forest-teal">Camp Operations</h2>
              <Link
                href="/dashboard/admin/camps"
                className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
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
                    className="inline-flex h-9 items-center rounded-lg bg-forest-teal px-3.5 text-xs font-semibold text-white hover:bg-clinical-teal"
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
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-clinical-border bg-soft-bg p-3.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-forest-teal">{c.title}</p>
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
            <div className="flex items-center justify-between border-b border-clinical-border pb-3">
              <h2 className="text-section-title text-forest-teal">Recent Activity</h2>
              <Link
                href="/dashboard/admin/activity-logs"
                className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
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
                    className="flex items-center justify-between gap-3 rounded-xl border border-clinical-border bg-soft-bg p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-xs font-semibold text-clinical-teal">
                        {log.action}
                      </p>
                      <p className="truncate text-xs text-ink-secondary">
                        {log.actor_role ?? "SYSTEM"} · {log.detail ?? log.resource_type}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-ink-muted">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        <span>{new Date(log.created_at).toLocaleString()}</span>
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
    </div>
  );
}
