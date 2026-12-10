"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  HandHelping,
  MapPin,
  PlusCircle,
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
import { ProgressBar } from "@/components/data-display/ProgressIndicators";
import { Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchCampOperationsList,
  fetchCampOperationsWorkspace,
  transitionCampLifecycle,
  updateCampChecklistItem,
} from "@/services/camp-operations.service";
import { fetchOrganizerOverview } from "@/services/organizer.service";
import type {
  CampOperationItem,
  CampOperationsWorkspaceResponse,
} from "@/types/camp-operations";
import type { OrganizerOverview } from "@/types/organizer";

export default function OrganizerOverviewPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<OrganizerOverview | null>(null);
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

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [data, opsRes] = await Promise.all([
        fetchOrganizerOverview(),
        fetchCampOperationsList({ page: 1, page_size: 10 }).catch(() => null),
      ]);
      setOverview(data);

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
      pushToast({
        title: "Failed to load organizer overview",
        description: msg,
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [loadWorkspace, pushToast, selectedCampId]);

  useEffect(() => {
    void loadOverview();
    // Initial hydration runs once on mount; camp switcher updates workspace separately.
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
        await loadOverview();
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
    [activeCamp, loadOverview, pushToast]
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

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const zones = useMemo(
    () =>
      buildCampCommandZones({
        roleScope: "ORGANIZER",
        camp: activeCamp,
        workspace,
        totals: {
          totalCamps: overview?.total_camps ?? 0,
          ongoingCamps: overview?.ongoing_camps ?? 0,
          upcomingCamps: overview?.upcoming_camps ?? 0,
          primaryPopulationLabel: "Camp Registrations",
          primaryPopulationValue: overview?.total_registrations ?? 0,
          doctorsCount: overview?.assigned_doctors ?? 0,
          volunteersCount: overview?.assigned_volunteers ?? 0,
          appointmentsOrPendingCount: overview?.pending_registrations ?? 0,
          appointmentsOrPendingLabel: "Pending Attendance",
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
        id: "org-stat-camps",
        label: "Managed Camps",
        value: String(overview?.total_camps ?? 0),
        statusLabel: `${overview?.ongoing_camps ?? 0} Ongoing`,
        tone: (overview?.ongoing_camps ?? 0) > 0 ? "emerald" : "cyan",
        zoneId: "overview",
        icon: <Tent className="h-3.5 w-3.5" />,
      },
      {
        id: "org-stat-regs",
        label: "Registrations",
        value: activeCamp
          ? `${activeCamp.registered_count}/${activeCamp.max_capacity}`
          : String(overview?.total_registrations ?? 0),
        statusLabel: `${overview?.pending_registrations ?? 0} Pending`,
        tone: (overview?.pending_registrations ?? 0) > 0 ? "amber" : "cyan",
        zoneId: "registration",
        icon: <QrCode className="h-3.5 w-3.5" />,
      },
      {
        id: "org-stat-docs",
        label: "Doctors Rostered",
        value: String(overview?.assigned_doctors ?? 0),
        statusLabel: "Verified Staff",
        tone: "blue",
        zoneId: "consultation",
        icon: <Stethoscope className="h-3.5 w-3.5" />,
      },
      {
        id: "org-stat-vols",
        label: "Volunteers",
        value: String(overview?.assigned_volunteers ?? 0),
        statusLabel: "Field Support",
        tone: "emerald",
        zoneId: "waiting",
        icon: <HandHelping className="h-3.5 w-3.5" />,
      },
    ],
    [activeCamp, overview]
  );

  return (
    <CommandCenterShell
      badgeLabel={
        overview?.organization_type
          ? `APPROVED ORGANIZER · ${overview.organization_type}`
          : "APPROVED ORGANIZER"
      }
      badgeTone="amber"
      roleAccent="amber"
      title={overview?.organization_name ?? "Health Camp Operations Center"}
      subtitle={`Managed by ${overview?.organizer_name ?? "Organizer"} · ${todayLabel}`}
      loading={loading}
      hasData={Boolean(overview)}
      errorMsg={errorMsg}
      onRefresh={() => void loadOverview()}
      camps={opsCamps.map(toCampChoice)}
      selectedCampId={activeCamp?.id}
      onSelectCamp={(id) => void handleSelectCamp(id)}
      zones={zones}
      floatingStats={floatingStats}
      headerActions={
        <Link href="/dashboard/organizer/camps/new">
          <Button
            size="sm"
            variant="primary"
            leftIcon={<PlusCircle className="h-3.5 w-3.5" />}
          >
            Create Camp
          </Button>
        </Link>
      }
    >
      {/* Profile Readiness & Operational Quick Actions Bar */}
      <GlassCard className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="w-full max-w-md">
            <ProgressBar
              label="Organization Profile Completion"
              value={overview?.profile_completion_percent ?? 0}
              tone="cyan"
            />
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link href="/dashboard/organizer/doctors">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<Stethoscope className="h-4 w-4" />}
              >
                Coordinate Doctors
              </Button>
            </Link>
            <Link href="/dashboard/organizer/checkin">
              <Button
                size="sm"
                variant="outline"
                leftIcon={<QrCode className="h-4 w-4" />}
              >
                QR Check-In Desk
              </Button>
            </Link>
            <Link href="/dashboard/organizer/attendance">
              <Button
                size="sm"
                variant="outline"
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
              >
                Attendance Desk
              </Button>
            </Link>
            <Link href="/dashboard/organizer/schedule">
              <Button
                size="sm"
                variant="outline"
                leftIcon={<CalendarClock className="h-4 w-4" />}
              >
                Camp Schedule
              </Button>
            </Link>
            <Link href="/dashboard/organizer/analytics">
              <Button
                size="sm"
                variant="outline"
                leftIcon={<Activity className="h-4 w-4" />}
              >
                Camp Analytics
              </Button>
            </Link>
          </div>
        </div>
      </GlassCard>

      {/* 8 Real KPI Cards */}
      {loading && !overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Total Managed Camps"
            value={String(overview.total_camps)}
            icon={<Tent className="h-4 w-4" />}
            supportingText="All camps under your organization"
          />
          <StatCard
            label="Upcoming Camps"
            value={String(overview.upcoming_camps)}
            icon={<CalendarClock className="h-4 w-4" />}
            supportingText="Scheduled and accepting registrations"
          />
          <StatCard
            label="Ongoing Camps"
            value={String(overview.ongoing_camps)}
            delta={overview.ongoing_camps > 0 ? "Live" : undefined}
            deltaTone="mint"
            icon={<Activity className="h-4 w-4" />}
            supportingText="Currently operating in the field"
          />
          <StatCard
            label="Completed Camps"
            value={String(overview.completed_camps)}
            icon={<CheckCircle2 className="h-4 w-4" />}
            supportingText="Finished community sessions"
          />
          <StatCard
            label="Total Registrations"
            value={String(overview.total_registrations)}
            icon={<Users className="h-4 w-4" />}
            supportingText="Active patient camp enrollments"
          />
          <StatCard
            label="Pending Attendance"
            value={String(overview.pending_registrations)}
            delta={overview.pending_registrations > 0 ? "Awaiting Check-In" : undefined}
            deltaTone="amber"
            icon={<ClipboardList className="h-4 w-4" />}
            supportingText="Registered awaiting check-in"
          />
          <StatCard
            label="Assigned Doctors"
            value={String(overview.assigned_doctors)}
            icon={<Stethoscope className="h-4 w-4" />}
            supportingText="Verified physicians rostered"
          />
          <StatCard
            label="Assigned Volunteers"
            value={String(overview.assigned_volunteers)}
            icon={<HandHelping className="h-4 w-4" />}
            supportingText="Active field support team"
          />
        </div>
      ) : null}

      {/* Operational Schedules, Registrations & Staff Roster */}
      {overview ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <GlassCard className="space-y-4 p-6 lg:col-span-7">
            <div className="flex items-center justify-between border-b border-clinical-border pb-3">
              <h2 className="font-display text-base font-bold text-forest-teal">
                Upcoming &amp; Active Camp Schedule
              </h2>
              <Link
                href="/dashboard/organizer/camps"
                className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
              >
                Manage All
              </Link>
            </div>
            {[...overview.active_camps, ...overview.upcoming_camp_list].length === 0 ? (
              <p className="py-6 text-center text-xs text-ink-muted">
                No upcoming or active camps scheduled yet. Create your first health camp
                to begin.
              </p>
            ) : (
              <div className="space-y-3">
                {[...overview.active_camps, ...overview.upcoming_camp_list]
                  .slice(0, 5)
                  .map((camp) => (
                    <div
                      key={camp.id}
                      className="flex flex-col gap-2 rounded-xl border border-clinical-border bg-soft-bg p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-forest-teal">
                            {camp.title}
                          </span>
                          <Badge
                            tone={camp.status === "ONGOING" ? "emerald" : "cyan"}
                            label={camp.status}
                          />
                        </div>
                        <p className="mt-1 flex items-center gap-1.5 text-ink-secondary">
                          <MapPin className="h-3.5 w-3.5 text-brand-turquoise" />
                          {camp.location_name}, {camp.city} ·{" "}
                          {new Date(camp.start_datetime).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          tone="blue"
                          label={`${camp.registered_count}/${camp.max_capacity} Reg`}
                        />
                        <Link href={`/dashboard/organizer/camps?campId=${camp.id}`}>
                          <Button size="sm" variant="outline">
                            Details
                          </Button>
                        </Link>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </GlassCard>

          <div className="space-y-5 lg:col-span-5">
            <GlassCard className="space-y-3 p-5">
              <div className="flex items-center justify-between border-b border-clinical-border pb-2.5">
                <h2 className="font-display text-sm font-bold text-forest-teal">
                  Recent Registrations
                </h2>
                <Link
                  href="/dashboard/organizer/registrations"
                  className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
                >
                  View All
                </Link>
              </div>
              {overview.recent_registrations.length === 0 ? (
                <p className="text-xs text-ink-muted">No patient registrations yet.</p>
              ) : (
                overview.recent_registrations.slice(0, 4).map((r) => (
                  <div
                    key={r.registration_id}
                    className="flex items-center justify-between rounded-xl border border-clinical-border bg-soft-bg p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-forest-teal">{r.patient_name}</p>
                      <p className="text-ink-secondary">
                        {r.registration_code} · {r.camp_title}
                      </p>
                    </div>
                    <Badge
                      tone={r.status === "ATTENDED" ? "emerald" : "cyan"}
                      label={r.status}
                    />
                  </div>
                ))
              )}
            </GlassCard>

            <GlassCard className="space-y-3 p-5">
              <div className="flex items-center justify-between border-b border-clinical-border pb-2.5">
                <h2 className="font-display text-sm font-bold text-forest-teal">
                  Staff Roster Snapshot
                </h2>
                <Link
                  href="/dashboard/organizer/volunteers"
                  className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
                >
                  Manage
                </Link>
              </div>
              {overview.recent_doctor_assignments.length === 0 &&
              overview.recent_volunteer_assignments.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  No doctors or volunteers assigned yet.
                </p>
              ) : (
                <>
                  {overview.recent_doctor_assignments.slice(0, 2).map((d) => (
                    <div
                      key={d.assignment_id}
                      className="flex items-center justify-between rounded-xl border border-clinical-border bg-soft-bg p-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-forest-teal">{d.doctor_name}</p>
                        <p className="text-ink-secondary">
                          {d.specialization} · {d.camp_title}
                        </p>
                      </div>
                      <Badge tone="emerald" label={d.station_label} />
                    </div>
                  ))}
                  {overview.recent_volunteer_assignments.slice(0, 2).map((v) => (
                    <div
                      key={v.assignment_id}
                      className="flex items-center justify-between rounded-xl border border-clinical-border bg-soft-bg p-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-forest-teal">
                          {v.volunteer_name}
                        </p>
                        <p className="text-ink-secondary">{v.camp_title}</p>
                      </div>
                      <Badge tone="blue" label={v.station_role} />
                    </div>
                  ))}
                </>
              )}
              <Link
                href="/dashboard/organizer/notifications"
                className="flex items-center justify-between rounded-xl border border-clinical-border bg-mint-surface px-3 py-2 text-xs text-forest-teal transition hover:border-brand-turquoise"
              >
                <span className="flex items-center gap-2 font-medium">
                  <Bell className="h-3.5 w-3.5 text-brand-turquoise" />
                  Unread Notifications
                </span>
                <span className="font-mono font-bold">
                  {overview.unread_notifications}
                </span>
              </Link>
            </GlassCard>
          </div>
        </div>
      ) : null}
    </CommandCenterShell>
  );
}
