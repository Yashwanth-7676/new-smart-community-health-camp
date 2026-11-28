"use client";

import { useCallback, useEffect, useState } from "react";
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
  RefreshCw,
  Stethoscope,
  Tent,
  Users,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { ProgressBar } from "@/components/data-display/ProgressIndicators";
import { Alert } from "@/components/feedback/Alert";
import { Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchOrganizerOverview } from "@/services/organizer.service";
import type { OrganizerOverview } from "@/types/organizer";

export default function OrganizerOverviewPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<OrganizerOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchOrganizerOverview();
      setOverview(data);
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
  }, [pushToast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="space-y-6">
      {/* Command Center Welcome Banner */}
      <GlassCard variant="floating" className="p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge label="APPROVED ORGANIZER" tone="emerald" dot />
              {overview?.organization_type ? (
                <Badge label={overview.organization_type} tone="cyan" />
              ) : null}
            </div>
            <h1 className="text-page-title">
              {overview?.organization_name ?? "Health Camp Operations Center"}
            </h1>
            <p className="text-sm text-ink-secondary">
              Managed by {overview?.organizer_name ?? "Organizer"} · {todayLabel}
            </p>
            <div className="max-w-sm pt-1">
              <ProgressBar
                label="Organization Profile Completion"
                value={overview?.profile_completion_percent ?? 0}
                tone="cyan"
              />
            </div>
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

        <div className="mt-5 flex flex-wrap gap-2.5 border-t border-white/10 pt-5">
          <Link href="/dashboard/organizer/camps/new">
            <Button
              size="sm"
              variant="primary"
              leftIcon={<PlusCircle className="h-4 w-4" />}
            >
              Create Health Camp
            </Button>
          </Link>
          <Link href="/dashboard/organizer/doctors">
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Stethoscope className="h-4 w-4" />}
            >
              Coordinate Doctors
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
      </GlassCard>

      {errorMsg ? <Alert variant="error" title={errorMsg} /> : null}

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

      {overview ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Upcoming & Active Camps */}
          <GlassCard className="space-y-4 p-6 lg:col-span-7">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-base font-bold text-ink-primary">
                Upcoming &amp; Active Camp Schedule
              </h2>
              <Link
                href="/dashboard/organizer/camps"
                className="text-xs font-medium text-neon-cyan hover:underline"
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
                      className="flex flex-col gap-2 rounded-xl border border-white/10 bg-deep-navy/70 p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-ink-primary">
                            {camp.title}
                          </span>
                          <Badge
                            tone={camp.status === "ONGOING" ? "emerald" : "cyan"}
                            label={camp.status}
                          />
                        </div>
                        <p className="mt-1 flex items-center gap-1.5 text-ink-muted">
                          <MapPin className="h-3.5 w-3.5 text-neon-cyan" />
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

          {/* Operational Feeds */}
          <div className="space-y-5 lg:col-span-5">
            <GlassCard className="space-y-3 p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-ink-primary">
                  Recent Registrations
                </h2>
                <Link
                  href="/dashboard/organizer/registrations"
                  className="text-xs text-neon-cyan hover:underline"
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
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink-primary">{r.patient_name}</p>
                      <p className="text-ink-muted">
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
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-ink-primary">
                  Staff Roster Snapshot
                </h2>
                <Link
                  href="/dashboard/organizer/volunteers"
                  className="text-xs text-neon-cyan hover:underline"
                >
                  Manage
                </Link>
              </div>
              {overview.recent_doctor_assignments.slice(0, 2).map((d) => (
                <div
                  key={d.assignment_id}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-deep-navy/70 p-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink-primary">{d.doctor_name}</p>
                    <p className="text-ink-muted">
                      {d.specialization} · {d.camp_title}
                    </p>
                  </div>
                  <Badge tone="emerald" label={d.station_label} />
                </div>
              ))}
              {overview.recent_volunteer_assignments.slice(0, 2).map((v) => (
                <div
                  key={v.assignment_id}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-deep-navy/70 p-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink-primary">{v.volunteer_name}</p>
                    <p className="text-ink-muted">{v.camp_title}</p>
                  </div>
                  <Badge tone="blue" label={v.station_role} />
                </div>
              ))}
              <Link
                href="/dashboard/organizer/notifications"
                className="flex items-center justify-between rounded-xl border border-neon-cyan/25 bg-neon-cyan/5 px-3 py-2 text-xs text-neon-cyan hover:bg-neon-cyan/10"
              >
                <span className="flex items-center gap-2 font-medium">
                  <Bell className="h-3.5 w-3.5" />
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
    </div>
  );
}
