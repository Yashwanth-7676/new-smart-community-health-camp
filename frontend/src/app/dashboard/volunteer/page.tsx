"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Compass,
  MapPin,
  QrCode,
  UserCheck,
  Users,
} from "lucide-react";
import {
  CommandCenterShell,
  type CommandCenterStatCardData,
  buildVolunteerCommandZones,
  resolveVolunteerAssignedZone,
  selectVolunteerAssignments,
  toVolunteerCampChoice,
} from "@/components/command-center";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchCheckinOverview } from "@/services/checkin.service";
import { fetchVolunteerOverview } from "@/services/volunteer.service";
import type { CampCheckinOverviewResponse } from "@/types/checkin";
import type { VolunteerOverview } from "@/types/volunteer";

export default function VolunteerOverviewPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<VolunteerOverview | null>(null);
  const [selectedCampId, setSelectedCampId] = useState<string>("");
  const [checkinOverview, setCheckinOverview] =
    useState<CampCheckinOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadCheckinForCamp = useCallback(async (campId: string) => {
    if (!campId) {
      setCheckinOverview(null);
      return;
    }
    try {
      const ov = await fetchCheckinOverview(campId);
      setCheckinOverview(ov);
    } catch {
      // Check-in desk overview stays null if camp check-in is not yet open
      setCheckinOverview(null);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchVolunteerOverview();
      setOverview(data);

      const assignments = selectVolunteerAssignments(data);
      const nextCampId =
        assignments.find((a) => a.camp_id === selectedCampId)?.camp_id ??
        assignments.find((a) => a.assignment_status === "CHECKED_IN")?.camp_id ??
        assignments[0]?.camp_id ??
        "";

      setSelectedCampId(nextCampId);
      await loadCheckinForCamp(nextCampId);
    } catch (err) {
      const msg = extractApiErrorMessage(err);
      setErrorMsg(msg);
      pushToast({
        title: "Failed to load volunteer overview",
        description: msg,
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [loadCheckinForCamp, pushToast, selectedCampId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const assignments = useMemo(() => selectVolunteerAssignments(overview), [overview]);

  const activeAssignment = useMemo(
    () =>
      assignments.find((a) => a.camp_id === selectedCampId) ??
      overview?.next_assignment ??
      assignments[0] ??
      null,
    [assignments, overview?.next_assignment, selectedCampId]
  );

  const handleSelectCamp = (campId: string) => {
    setSelectedCampId(campId);
    void loadCheckinForCamp(campId);
  };

  const assignedZone = resolveVolunteerAssignedZone(activeAssignment?.station_role);

  const zones = useMemo(
    () =>
      buildVolunteerCommandZones({
        overview,
        activeAssignment,
        checkinOverview,
      }),
    [activeAssignment, checkinOverview, overview]
  );

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const floatingStats: CommandCenterStatCardData[] = useMemo(
    () => [
      {
        id: "vol-float-zone",
        label: "Assigned Zone",
        value: activeAssignment ? activeAssignment.station_role : "Standby",
        statusLabel: activeAssignment ? activeAssignment.assignment_status : "Unassigned",
        meta: activeAssignment?.location_name,
        tone:
          activeAssignment?.assignment_status === "CHECKED_IN"
            ? "emerald"
            : activeAssignment
              ? "cyan"
              : "blue",
        zoneId: assignedZone,
        icon: <MapPin className="h-3.5 w-3.5" />,
      },
      {
        id: "vol-float-checkin",
        label: "Check-In Desk",
        value: checkinOverview
          ? `${checkinOverview.checked_in_count}/${checkinOverview.total_registered}`
          : String(overview?.active_assignments ?? 0),
        statusLabel: checkinOverview
          ? `${checkinOverview.checkin_progress_percent}% Arrived`
          : "Active Shifts",
        tone:
          checkinOverview && checkinOverview.checked_in_count > 0 ? "emerald" : "cyan",
        zoneId: "registration",
        icon: <QrCode className="h-3.5 w-3.5" />,
      },
      {
        id: "vol-float-queue",
        label: "Live Queue",
        value: checkinOverview
          ? String(checkinOverview.waiting_count)
          : String(overview?.upcoming_assignments ?? 0),
        statusLabel: checkinOverview
          ? `${checkinOverview.in_service_count} In Service`
          : "Upcoming Shifts",
        tone:
          (checkinOverview?.waiting_count ?? 0) > 12
            ? "amber"
            : checkinOverview
              ? "cyan"
              : "blue",
        zoneId: "waiting",
        icon: <Users className="h-3.5 w-3.5" />,
      },
      {
        id: "vol-float-tasks",
        label: "Pending Tasks",
        value: String(overview?.pending_tasks ?? 0),
        statusLabel: `${overview?.completed_tasks ?? 0} Completed`,
        tone: (overview?.pending_tasks ?? 0) > 0 ? "amber" : "emerald",
        zoneId: "pharmacy",
        icon: <CheckSquare className="h-3.5 w-3.5" />,
      },
    ],
    [activeAssignment, assignedZone, checkinOverview, overview]
  );

  return (
    <CommandCenterShell
      roleAccent="mint"
      badgeLabel={
        activeAssignment
          ? `FIELD OPERATIONS · ${activeAssignment.station_role}`
          : "ACTIVE VOLUNTEER"
      }
      badgeTone="mint"
      title={`Welcome, ${overview?.volunteer_name ?? "Volunteer"}`}
      subtitle={
        activeAssignment
          ? `${activeAssignment.camp_title} · ${activeAssignment.location_name}, ${activeAssignment.city} · Availability: ${overview?.availability ?? "Active"} · ${todayLabel}`
          : `Coordinate assigned health camps, QR gate check-ins, and field duties · Availability: ${overview?.availability ?? "Active"} · ${todayLabel}`
      }
      loading={loading}
      hasData={Boolean(overview)}
      errorMsg={errorMsg}
      onRefresh={() => void loadOverview()}
      camps={assignments.map(toVolunteerCampChoice)}
      selectedCampId={activeAssignment?.camp_id}
      onSelectCamp={handleSelectCamp}
      initialZone={assignedZone}
      zones={zones}
      floatingStats={floatingStats}
      headerActions={
        <Link href="/dashboard/volunteer/checkin">
          <Button
            size="md"
            variant="primary"
            className="min-h-[44px]"
            leftIcon={<QrCode className="h-4 w-4" />}
          >
            QR Check-In
          </Button>
        </Link>
      }
    >
      {/* Quick Field Operations Actions */}
      <GlassCard className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-clinical-border pb-3">
          <div>
            <h2 className="text-section-title text-forest-teal">
              Field Operations Actions
            </h2>
            <p className="text-xs text-ink-secondary">
              High-contrast controls sized for rapid mobile and gate desk use.
            </p>
          </div>
          {overview ? (
            <Badge label={`Availability: ${overview.availability}`} tone="mint" dot />
          ) : null}
        </div>

        <div className="flex flex-wrap gap-3">
          <Link href="/dashboard/volunteer/checkin">
            <Button
              size="md"
              variant="primary"
              className="min-h-[44px]"
              leftIcon={<QrCode className="h-4 w-4" />}
            >
              QR Check-In Scanner
            </Button>
          </Link>
          <Link href="/dashboard/volunteer/attendance">
            <Button
              size="md"
              variant="secondary"
              className="min-h-[44px]"
              leftIcon={<ClipboardCheck className="h-4 w-4" />}
            >
              Shift Check-In
            </Button>
          </Link>
          <Link href="/dashboard/volunteer/tasks">
            <Button
              size="md"
              variant="outline"
              className="min-h-[44px]"
              leftIcon={<CheckSquare className="h-4 w-4" />}
            >
              My Tasks
            </Button>
          </Link>
          <Link href="/dashboard/volunteer/registration-assistance">
            <Button
              size="md"
              variant="outline"
              className="min-h-[44px]"
              leftIcon={<UserCheck className="h-4 w-4" />}
            >
              Registration Assistance
            </Button>
          </Link>
          <Link href="/dashboard/volunteer/assignments">
            <Button
              size="md"
              variant="outline"
              className="min-h-[44px]"
              leftIcon={<Compass className="h-4 w-4" />}
            >
              All Assignments
            </Button>
          </Link>
          <Link href="/dashboard/volunteer/camp-info">
            <Button
              size="md"
              variant="outline"
              className="min-h-[44px]"
              leftIcon={<MapPin className="h-4 w-4" />}
            >
              Camp Info
            </Button>
          </Link>
        </div>
      </GlassCard>

      {errorMsg ? <Alert variant="error" title={errorMsg} /> : null}

      {/* Today's Primary Assignment Highlight */}
      {activeAssignment ? (
        <GlassCard className="border-brand-turquoise/35 bg-mint-surface/60 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge label="CURRENT ASSIGNMENT" tone="mint" dot />
                <Badge
                  label={activeAssignment.assignment_status}
                  tone={
                    activeAssignment.assignment_status === "CHECKED_IN"
                      ? "emerald"
                      : "cyan"
                  }
                />
              </div>
              <h2 className="font-display text-lg font-bold text-forest-teal">
                {activeAssignment.camp_title} — {activeAssignment.station_role}
              </h2>
              <p className="text-xs text-ink-secondary">
                {activeAssignment.location_name}, {activeAssignment.city} · Reporting:{" "}
                {new Date(activeAssignment.reporting_time).toLocaleString()}
              </p>
              {activeAssignment.reporting_instructions ? (
                <p className="pt-1 text-xs font-medium text-clinical-teal">
                  {activeAssignment.reporting_instructions}
                </p>
              ) : null}
            </div>
            <Link href="/dashboard/volunteer/checkin">
              <Button
                size="sm"
                variant="primary"
                leftIcon={<QrCode className="h-4 w-4" />}
              >
                Open Check-In Desk
              </Button>
            </Link>
          </div>
        </GlassCard>
      ) : null}

      {/* Real KPI Grid */}
      {loading && !overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Assigned Camps"
            value={String(overview.assigned_camps)}
            icon={<Compass className="h-4 w-4" />}
            supportingText={`${overview.upcoming_assignments} upcoming · ${overview.active_assignments} checked in`}
          />
          <StatCard
            label="Completed Shifts"
            value={String(overview.completed_assignments)}
            icon={<CheckCircle2 className="h-4 w-4" />}
            supportingText="Verified check-out completed"
          />
          <StatCard
            label="Pending Tasks"
            value={String(overview.pending_tasks)}
            delta={overview.pending_tasks > 0 ? "Action Needed" : "All Clear"}
            deltaTone={overview.pending_tasks > 0 ? "amber" : "mint"}
            icon={<CheckSquare className="h-4 w-4" />}
            supportingText={`${overview.completed_tasks} completed tasks`}
          />
          <StatCard
            label="Unread Alerts"
            value={String(overview.unread_notifications)}
            icon={<Bell className="h-4 w-4" />}
            supportingText="Camp schedule & assignment updates"
          />
        </div>
      ) : null}

      {overview ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <GlassCard className="space-y-3 p-5 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-clinical-border pb-2.5">
              <h2 className="font-display text-base font-bold text-forest-teal">
                Upcoming Camp Schedule
              </h2>
              <Link
                href="/dashboard/volunteer/schedule"
                className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
              >
                Timeline
              </Link>
            </div>
            {overview.upcoming_schedule.length === 0 ? (
              <p className="py-4 text-xs text-ink-muted">
                No upcoming camp shifts scheduled right now.
              </p>
            ) : (
              overview.upcoming_schedule.map((item) => (
                <div
                  key={item.assignment_id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-clinical-border bg-soft-bg p-3.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-forest-teal">{item.camp_title}</p>
                    <p className="text-ink-secondary">
                      {item.station_role} ·{" "}
                      {new Date(item.camp_start).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge
                    tone={
                      item.assignment_status === "CHECKED_IN"
                        ? "mint"
                        : item.assignment_status === "CANCELLED"
                          ? "coral"
                          : "cyan"
                    }
                    label={item.assignment_status}
                  />
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-clinical-border pb-2.5">
              <h2 className="font-display text-base font-bold text-forest-teal">
                Active Field Tasks
              </h2>
              <Link
                href="/dashboard/volunteer/tasks"
                className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
              >
                Manage All
              </Link>
            </div>
            {overview.active_tasks.length === 0 ? (
              <p className="py-4 text-xs text-ink-muted">No pending field tasks.</p>
            ) : (
              overview.active_tasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-clinical-border bg-soft-bg p-3.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-forest-teal">{task.title}</p>
                    <p className="text-ink-secondary">
                      {task.camp_title} · {task.category}
                    </p>
                  </div>
                  <Badge
                    tone={
                      task.status === "BLOCKED"
                        ? "coral"
                        : task.status === "COMPLETED"
                          ? "mint"
                          : "amber"
                    }
                    label={task.status}
                  />
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5 lg:col-span-6">
            <h2 className="border-b border-clinical-border pb-2.5 font-display text-base font-bold text-forest-teal">
              Assignment Status Breakdown
            </h2>
            {overview.assignment_status_breakdown.length === 0 ? (
              <p className="text-xs text-ink-muted">No assignments recorded yet.</p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {overview.assignment_status_breakdown.map((s) => (
                  <div
                    key={s.status}
                    className="flex items-center justify-between rounded-xl border border-clinical-border bg-soft-bg p-3.5 text-xs"
                  >
                    <span className="font-medium text-ink-secondary">{s.status}</span>
                    <span className="font-mono font-bold text-forest-teal">
                      {s.count}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-clinical-border pb-2.5">
              <h2 className="font-display text-base font-bold text-forest-teal">
                Recent Field Activity
              </h2>
              <Link
                href="/dashboard/volunteer/notifications"
                className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
              >
                Notifications ({overview.unread_notifications})
              </Link>
            </div>
            {overview.recent_activity.length === 0 ? (
              <p className="text-xs text-ink-muted">No recent logged activity.</p>
            ) : (
              overview.recent_activity.map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-clinical-border bg-soft-bg p-3.5 text-xs"
                >
                  <div>
                    <p className="font-mono font-semibold text-forest-teal">
                      {act.action}
                    </p>
                    {act.detail ? (
                      <p className="text-ink-secondary">{act.detail}</p>
                    ) : null}
                  </div>
                  <span className="text-ink-muted">
                    <CalendarClock className="inline h-3.5 w-3.5" aria-hidden="true" />{" "}
                    {new Date(act.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))
            )}
          </GlassCard>
        </div>
      ) : null}
    </CommandCenterShell>
  );
}
