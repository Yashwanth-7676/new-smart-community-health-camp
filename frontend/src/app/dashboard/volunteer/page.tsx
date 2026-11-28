"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Compass,
  MapPin,
  RefreshCw,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchVolunteerOverview } from "@/services/volunteer.service";
import type { VolunteerOverview } from "@/types/volunteer";

export default function VolunteerOverviewPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<VolunteerOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchVolunteerOverview();
      setOverview(data);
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
  }, [pushToast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  return (
    <div className="space-y-6">
      {/* Welcome & Next Assignment Banner */}
      <GlassCard variant="floating" className="p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge label="ACTIVE VOLUNTEER" tone="emerald" dot />
              {overview ? (
                <Badge label={`Availability: ${overview.availability}`} tone="cyan" />
              ) : null}
            </div>
            <h1 className="text-page-title">
              Welcome, {overview?.volunteer_name ?? "Volunteer"}
            </h1>
            <p className="text-sm text-ink-secondary">
              Coordinate your assigned health camps, field duties, shift check-ins, and
              patient registration assistance from one responsive workspace.
            </p>
          </div>

          <Button
            size="sm"
            variant="outline"
            loading={loading}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => void loadOverview()}
          >
            Refresh
          </Button>
        </div>

        {overview?.next_assignment ? (
          <div className="mt-5 rounded-2xl border border-neon-cyan/30 bg-neon-cyan/5 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-neon-cyan">
                  Next Scheduled Assignment
                </p>
                <p className="mt-0.5 font-display text-base font-bold text-ink-primary">
                  {overview.next_assignment.camp_title} ·{" "}
                  {overview.next_assignment.station_role}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-secondary">
                  <MapPin className="h-3.5 w-3.5 text-neon-cyan" />
                  {overview.next_assignment.location_name},{" "}
                  {overview.next_assignment.city} · Report by{" "}
                  {new Date(overview.next_assignment.reporting_time).toLocaleString()}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href="/dashboard/volunteer/attendance">
                  <Button
                    size="sm"
                    variant="primary"
                    leftIcon={<ClipboardCheck className="h-4 w-4" />}
                  >
                    Shift Check-In
                  </Button>
                </Link>
                <Link href="/dashboard/volunteer/camp-info">
                  <Button size="sm" variant="secondary">
                    Field Brief
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2.5 border-t border-white/10 pt-5">
          <Link href="/dashboard/volunteer/tasks">
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<CheckSquare className="h-4 w-4" />}
            >
              My Tasks
            </Button>
          </Link>
          <Link href="/dashboard/volunteer/registration-assistance">
            <Button
              size="sm"
              variant="outline"
              leftIcon={<UserCheck className="h-4 w-4" />}
            >
              Registration Assistance
            </Button>
          </Link>
          <Link href="/dashboard/volunteer/assignments">
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Compass className="h-4 w-4" />}
            >
              All Assignments
            </Button>
          </Link>
        </div>
      </GlassCard>

      {errorMsg ? <Alert variant="error" title={errorMsg} /> : null}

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
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h2 className="font-display text-base font-bold text-ink-primary">
                Upcoming Camp Schedule
              </h2>
              <Link
                href="/dashboard/volunteer/schedule"
                className="text-xs text-neon-cyan hover:underline"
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
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink-primary">{item.camp_title}</p>
                    <p className="text-ink-muted">
                      {item.station_role} ·{" "}
                      {new Date(item.camp_start).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge tone="cyan" label={item.assignment_status} />
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5 lg:col-span-6">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h2 className="font-display text-base font-bold text-ink-primary">
                Active Field Tasks
              </h2>
              <Link
                href="/dashboard/volunteer/tasks"
                className="text-xs text-neon-cyan hover:underline"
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
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink-primary">{task.title}</p>
                    <p className="text-ink-muted">
                      {task.camp_title} · {task.category}
                    </p>
                  </div>
                  <Badge
                    tone={task.status === "BLOCKED" ? "crimson" : "blue"}
                    label={task.status}
                  />
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5 lg:col-span-6">
            <h2 className="font-display text-base font-bold text-ink-primary">
              Assignment Status Breakdown
            </h2>
            {overview.assignment_status_breakdown.length === 0 ? (
              <p className="text-xs text-ink-muted">No assignments recorded yet.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {overview.assignment_status_breakdown.map((s) => (
                  <div
                    key={s.status}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                  >
                    <span className="font-medium text-ink-secondary">{s.status}</span>
                    <span className="font-mono font-bold text-neon-cyan">{s.count}</span>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5 lg:col-span-6">
            <h2 className="font-display text-base font-bold text-ink-primary">
              Recent Field Activity
            </h2>
            {overview.recent_activity.length === 0 ? (
              <p className="text-xs text-ink-muted">No recent logged activity.</p>
            ) : (
              overview.recent_activity.map((act) => (
                <div
                  key={act.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                >
                  <div>
                    <p className="font-mono font-semibold text-ink-primary">
                      {act.action}
                    </p>
                    {act.detail ? <p className="text-ink-muted">{act.detail}</p> : null}
                  </div>
                  <span className="text-ink-muted">
                    <CalendarClock className="inline h-3.5 w-3.5" />{" "}
                    {new Date(act.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))
            )}
          </GlassCard>
        </div>
      ) : null}
    </div>
  );
}
