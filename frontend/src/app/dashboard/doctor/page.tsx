"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bell,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileHeart,
  Pill,
  RefreshCw,
  Stethoscope,
  Tent,
  Users,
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
import { Badge } from "@/components/data-display/Badge";
import { ChartContainer } from "@/components/data-display/ChartContainer";
import { Alert } from "@/components/feedback/Alert";
import { Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchDoctorOverview } from "@/services/doctor.service";
import type { DoctorOverview } from "@/types/doctor";

export default function DoctorOverviewPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<DoctorOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchDoctorOverview();
      setOverview(data);
    } catch (err) {
      const msg = extractApiErrorMessage(err);
      setErrorMsg(msg);
      pushToast({
        title: "Failed to load clinical overview",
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
      {/* Clinical Command Center Banner */}
      <GlassCard variant="floating" className="p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge label="VERIFIED PHYSICIAN" tone="emerald" dot />
              {overview ? (
                <>
                  <Badge label={`LIC: ${overview.license_number}`} tone="cyan" />
                  <Badge
                    label={overview.availability_status.replace("_", " ")}
                    tone={overview.availability_status === "AVAILABLE" ? "blue" : "amber"}
                  />
                </>
              ) : null}
            </div>
            <h1 className="text-page-title">
              Dr. {overview?.doctor_name ?? "Clinician"} — Clinical Command Center
            </h1>
            <p className="text-sm text-ink-secondary">
              {overview
                ? `${overview.specialization} · ${overview.qualifications}${overview.years_experience !== null ? ` · ${overview.years_experience} yrs exp` : ""}`
                : "Verified Clinical Workspace"}{" "}
              · {todayLabel}
            </p>
            {overview?.bio ? (
              <p className="text-xs leading-relaxed text-ink-muted">{overview.bio}</p>
            ) : null}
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
          <Link href="/dashboard/doctor/appointments">
            <Button
              size="sm"
              variant="primary"
              leftIcon={<CalendarCheck className="h-4 w-4" />}
            >
              Today&apos;s Appointments
            </Button>
          </Link>
          <Link href="/dashboard/doctor/consultations">
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Stethoscope className="h-4 w-4" />}
            >
              Consultations
            </Button>
          </Link>
          <Link href="/dashboard/doctor/prescriptions">
            <Button size="sm" variant="outline" leftIcon={<Pill className="h-4 w-4" />}>
              Write Prescription
            </Button>
          </Link>
          <Link href="/dashboard/doctor/records">
            <Button
              size="sm"
              variant="outline"
              leftIcon={<FileHeart className="h-4 w-4" />}
            >
              Add Medical Record
            </Button>
          </Link>
        </div>
      </GlassCard>

      {errorMsg ? <Alert variant="error" title={errorMsg} /> : null}

      {/* 6 Real Clinical KPIs */}
      {loading && !overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            label="Today's Appointments"
            value={String(overview.today_appointments)}
            icon={<Clock className="h-4 w-4" />}
            supportingText="Active patient slots scheduled today"
          />
          <StatCard
            label="Upcoming Appointments"
            value={String(overview.upcoming_appointments)}
            icon={<CalendarClock className="h-4 w-4" />}
            supportingText="Future assigned camp consultations"
          />
          <StatCard
            label="Completed Consultations"
            value={String(overview.completed_consultations)}
            icon={<CheckCircle2 className="h-4 w-4" />}
            supportingText="Finalized clinical evaluations"
          />
          <StatCard
            label="Pending Consultations"
            value={String(overview.pending_consultations)}
            icon={<Activity className="h-4 w-4" />}
            supportingText="Scheduled or in-progress notes"
          />
          <StatCard
            label="Assigned Health Camps"
            value={String(overview.assigned_camps)}
            icon={<Tent className="h-4 w-4" />}
            supportingText="Community camps on your roster"
          />
          <StatCard
            label="Total Patients Treated"
            value={String(overview.total_patients_treated)}
            icon={<Users className="h-4 w-4" />}
            supportingText="Distinct patients with completed care"
          />
        </div>
      ) : null}

      {/* Workload Chart + Today's Schedule */}
      {overview ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <ChartContainer
              title="7-Day Clinical Workload"
              subtitle="Verified daily appointments & consultation throughput"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.weekly_activity}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: "#A6B5C9", fontSize: 11 }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis allowDecimals={false} tick={{ fill: "#A6B5C9", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0D1626",
                      border: "1px solid rgba(0,217,255,0.25)",
                      borderRadius: "12px",
                      color: "#F4F8FF",
                      fontSize: "12px",
                    }}
                  />
                  <Bar
                    dataKey="appointments"
                    name="Appointments"
                    fill="#2563EB"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="consultations"
                    name="Consultations"
                    fill="#00D9FF"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>

          <GlassCard className="space-y-4 p-6 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h2 className="font-display text-base font-bold text-ink-primary">
                Today&apos;s Schedule
              </h2>
              <Link
                href="/dashboard/doctor/appointments"
                className="text-xs font-medium text-neon-cyan hover:underline"
              >
                View all
              </Link>
            </div>
            {overview.today_schedule.length === 0 ? (
              <p className="py-6 text-center text-xs text-ink-muted">
                No appointments scheduled for today.
              </p>
            ) : (
              <div className="space-y-2.5">
                {overview.today_schedule.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink-primary">{a.patient_name}</p>
                      <p className="text-ink-muted">
                        {new Date(a.slot_start).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        · {a.camp_title}
                      </p>
                    </div>
                    <Badge
                      tone={a.status === "COMPLETED" ? "emerald" : "cyan"}
                      label={a.attendance_status}
                    />
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      ) : null}

      {/* Upcoming + Recent Consultations + Assigned Camps */}
      {overview ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <GlassCard className="space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-ink-primary">
                Upcoming Appointments
              </h2>
              <Link
                href="/dashboard/doctor/appointments"
                className="text-xs text-neon-cyan hover:underline"
              >
                Manage
              </Link>
            </div>
            {overview.upcoming_schedule.length === 0 ? (
              <p className="text-xs text-ink-muted">No upcoming appointments.</p>
            ) : (
              overview.upcoming_schedule.slice(0, 4).map((a) => (
                <div
                  key={a.id}
                  className="rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                >
                  <p className="font-semibold text-ink-primary">{a.patient_name}</p>
                  <p className="text-ink-muted">
                    {new Date(a.slot_start).toLocaleString()} · {a.patient_code}
                  </p>
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-ink-primary">
                Recent Consultations
              </h2>
              <Link
                href="/dashboard/doctor/consultations"
                className="text-xs text-neon-cyan hover:underline"
              >
                Open
              </Link>
            </div>
            {overview.recent_consultations.length === 0 ? (
              <p className="text-xs text-ink-muted">No consultations recorded yet.</p>
            ) : (
              overview.recent_consultations.slice(0, 4).map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-ink-primary">{c.patient_name}</p>
                    <Badge
                      tone={c.status === "COMPLETED" ? "emerald" : "amber"}
                      label={c.status}
                    />
                  </div>
                  <p className="mt-0.5 text-ink-muted">
                    {c.diagnosis ?? c.chief_complaint ?? "Evaluation"}
                  </p>
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-ink-primary">
                Assigned Camps &amp; Alerts
              </h2>
              <Link
                href="/dashboard/doctor/camps"
                className="text-xs text-neon-cyan hover:underline"
              >
                All Camps
              </Link>
            </div>
            {overview.assigned_camp_summaries.length === 0 ? (
              <p className="text-xs text-ink-muted">No assigned camps yet.</p>
            ) : (
              overview.assigned_camp_summaries.slice(0, 3).map((camp) => (
                <div
                  key={camp.id}
                  className="rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-ink-primary">{camp.title}</p>
                    <Badge tone="cyan" label={camp.station_label} />
                  </div>
                  <p className="mt-0.5 text-ink-muted">
                    {camp.location_name} · {camp.registered_count} registered
                  </p>
                </div>
              ))
            )}
            <Link
              href="/dashboard/doctor/notifications"
              className="flex items-center justify-between rounded-xl border border-neon-cyan/25 bg-neon-cyan/5 px-3 py-2.5 text-xs text-neon-cyan hover:bg-neon-cyan/10"
            >
              <span className="flex items-center gap-2 font-medium">
                <Bell className="h-3.5 w-3.5" />
                Unread Clinical Notifications
              </span>
              <span className="font-mono font-bold">{overview.unread_notifications}</span>
            </Link>
          </GlassCard>
        </div>
      ) : null}
    </div>
  );
}
