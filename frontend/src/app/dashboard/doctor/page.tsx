"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Activity,
  Bell,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileHeart,
  Lock,
  Pill,
  ShieldCheck,
  Stethoscope,
  Tent,
  Users,
} from "lucide-react";
import {
  CommandCenterShell,
  type CommandCenterStatCardData,
  buildDoctorCommandZones,
  countDoctorWaitingToday,
  selectActiveDoctorAppointment,
  toDoctorCampChoice,
} from "@/components/command-center";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchDoctorOverview } from "@/services/doctor.service";
import type { DoctorOverview } from "@/types/doctor";

const DoctorWorkloadChart = dynamic(
  () => import("@/components/doctor/DoctorWorkloadChart"),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[356px] w-full rounded-2xl" />,
  }
);

export default function DoctorOverviewPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<DoctorOverview | null>(null);
  const [selectedCampId, setSelectedCampId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchDoctorOverview();
      setOverview(data);

      const camps = data.assigned_camp_summaries ?? [];
      setSelectedCampId((prev) => {
        if (prev && camps.some((c) => c.id === prev)) return prev;
        const ongoing = camps.find((c) => c.status === "ONGOING");
        return ongoing?.id ?? camps[0]?.id ?? "";
      });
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

  const activeCamp = useMemo(() => {
    const camps = overview?.assigned_camp_summaries ?? [];
    return camps.find((c) => c.id === selectedCampId) ?? camps[0] ?? null;
  }, [overview, selectedCampId]);

  const isVerified = overview?.verification_status === "APPROVED";
  const todaySchedule = useMemo(() => overview?.today_schedule ?? [], [overview]);
  const waitingCount = countDoctorWaitingToday(todaySchedule);
  const currentAppt = useMemo(
    () => selectActiveDoctorAppointment(todaySchedule, activeCamp?.id),
    [activeCamp?.id, todaySchedule]
  );

  const zones = useMemo(
    () => buildDoctorCommandZones({ overview, activeCamp }),
    [activeCamp, overview]
  );

  const floatingStats: CommandCenterStatCardData[] = useMemo(() => {
    const slotTime = currentAppt
      ? new Date(currentAppt.slot_start).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })
      : null;

    return [
      {
        id: "doc-float-today",
        label: "Today's Queue",
        value: String(overview?.today_appointments ?? 0),
        statusLabel: `${todaySchedule.length} Scheduled`,
        tone: todaySchedule.length > 0 ? "cyan" : "blue",
        zoneId: "waiting",
        icon: <CalendarClock className="h-3.5 w-3.5" />,
      },
      {
        id: "doc-float-current",
        label: "Current Patient",
        value: currentAppt ? currentAppt.patient_name : "Queue Clear",
        statusLabel: currentAppt ? currentAppt.attendance_status : "Standby",
        meta: currentAppt
          ? `${slotTime ?? ""} · ${currentAppt.patient_code}`
          : activeCamp?.station_label,
        tone:
          currentAppt?.consultation_status === "IN_PROGRESS"
            ? "emerald"
            : currentAppt
              ? "cyan"
              : "blue",
        zoneId: "consultation",
        icon: <Stethoscope className="h-3.5 w-3.5" />,
      },
      {
        id: "doc-float-waiting",
        label: "Waiting Count",
        value: String(waitingCount),
        statusLabel: `${overview?.pending_consultations ?? 0} Pending Notes`,
        tone: waitingCount > 5 ? "amber" : waitingCount > 0 ? "cyan" : "emerald",
        zoneId: "waiting",
        icon: <Users className="h-3.5 w-3.5" />,
      },
      {
        id: "doc-float-verify",
        label: "Verification",
        value: overview?.verification_status ?? "PENDING",
        statusLabel: isVerified ? "Clinical Access Active" : "Restricted Mode",
        tone: isVerified
          ? "emerald"
          : overview?.verification_status === "REJECTED"
            ? "crimson"
            : "amber",
        zoneId: "overview",
        icon: <ShieldCheck className="h-3.5 w-3.5" />,
      },
    ];
  }, [
    activeCamp?.station_label,
    currentAppt,
    isVerified,
    overview,
    todaySchedule.length,
    waitingCount,
  ]);

  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <CommandCenterShell
      roleAccent="cyan"
      badgeLabel={
        isVerified
          ? `VERIFIED PHYSICIAN · LIC ${overview?.license_number ?? ""}`
          : `VERIFICATION: ${overview?.verification_status ?? "PENDING"}`
      }
      badgeTone={
        isVerified
          ? "emerald"
          : overview?.verification_status === "REJECTED"
            ? "crimson"
            : "amber"
      }
      title={`Dr. ${overview?.doctor_name ?? "Clinician"} — Clinical Command Center`}
      subtitle={
        overview
          ? `${overview.specialization} · ${overview.qualifications}${overview.years_experience !== null ? ` · ${overview.years_experience} yrs exp` : ""} · ${todayLabel}`
          : `Verified Clinical Workspace · ${todayLabel}`
      }
      loading={loading}
      hasData={Boolean(overview)}
      errorMsg={errorMsg}
      onRefresh={() => void loadOverview()}
      camps={(overview?.assigned_camp_summaries ?? []).map(toDoctorCampChoice)}
      selectedCampId={activeCamp?.id}
      onSelectCamp={setSelectedCampId}
      initialZone="consultation"
      zones={zones}
      floatingStats={floatingStats}
      headerActions={
        <div className="flex flex-wrap items-center gap-2">
          {overview ? (
            <Badge
              label={overview.availability_status.replace("_", " ")}
              tone={overview.availability_status === "AVAILABLE" ? "mint" : "amber"}
              dot
            />
          ) : null}
          {isVerified ? (
            <Link href="/dashboard/doctor/consultations">
              <Button
                size="sm"
                variant="primary"
                leftIcon={<Stethoscope className="h-3.5 w-3.5" />}
              >
                Consultations
              </Button>
            </Link>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled
              leftIcon={<Lock className="h-3.5 w-3.5" />}
              title="Clinical consultations require administrator license verification"
            >
              Consultations Locked
            </Button>
          )}
        </div>
      }
      topAlert={
        overview && !isVerified ? (
          <Alert
            variant="warning"
            title="Doctor Verification Pending — Clinical Actions Restricted"
            description={`Your credential verification status is ${overview.verification_status}. Consultations, prescribing medications, and authoring clinical records remain disabled until an administrator verifies your license.`}
          />
        ) : null
      }
    >
      {/* Consultation Workspace Quick Actions (Respects Verification Status) */}
      <GlassCard className="space-y-3 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-clinical-border pb-3">
          <div>
            <h2 className="text-section-title text-forest-teal">
              Clinical Quick Actions
            </h2>
            <p className="text-xs text-ink-secondary">
              Direct access to today&apos;s queue, consultations, prescriptions, and
              medical records
            </p>
          </div>
          {!isVerified && overview ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Authoring disabled while verification is {overview.verification_status}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/dashboard/doctor/appointments">
            <Button
              size="sm"
              variant="primary"
              leftIcon={<CalendarCheck className="h-4 w-4" />}
            >
              Today&apos;s Appointments
            </Button>
          </Link>

          {isVerified ? (
            <>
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
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<Pill className="h-4 w-4" />}
                >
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
              <Link href="/dashboard/doctor/patients">
                <Button
                  size="sm"
                  variant="outline"
                  leftIcon={<Users className="h-4 w-4" />}
                >
                  Patient Workspace
                </Button>
              </Link>
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="secondary"
                disabled
                leftIcon={<Lock className="h-4 w-4" />}
                title="Requires APPROVED doctor verification"
              >
                Consultations (Verified Only)
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled
                leftIcon={<Lock className="h-4 w-4" />}
                title="Requires APPROVED doctor verification"
              >
                Write Prescription (Verified Only)
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled
                leftIcon={<Lock className="h-4 w-4" />}
                title="Requires APPROVED doctor verification"
              >
                Add Medical Record (Verified Only)
              </Button>
            </>
          )}
        </div>
      </GlassCard>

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
            delta={overview.pending_consultations > 0 ? "Action Needed" : "Clear"}
            deltaTone={overview.pending_consultations > 0 ? "amber" : "mint"}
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

      {/* Workload Chart + Today's Appointment Schedule */}
      {overview ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <DoctorWorkloadChart data={overview.weekly_activity} />
          </div>

          <GlassCard className="space-y-4 p-6 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-clinical-border pb-3">
              <h2 className="font-display text-base font-bold text-forest-teal">
                Today&apos;s Schedule
              </h2>
              <Link
                href="/dashboard/doctor/appointments"
                className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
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
                    className="flex items-center justify-between gap-3 rounded-xl border border-clinical-border bg-soft-bg p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-forest-teal">
                        {a.patient_name}
                      </p>
                      <p className="truncate text-ink-secondary">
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

      {/* Upcoming Appointments + Recent Consultations + Assigned Camps */}
      {overview ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <GlassCard className="space-y-3 p-5">
            <div className="flex items-center justify-between border-b border-clinical-border pb-2.5">
              <h2 className="font-display text-sm font-bold text-forest-teal">
                Upcoming Appointments
              </h2>
              <Link
                href="/dashboard/doctor/appointments"
                className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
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
                  className="rounded-xl border border-clinical-border bg-soft-bg p-3 text-xs"
                >
                  <p className="font-semibold text-forest-teal">{a.patient_name}</p>
                  <p className="mt-0.5 text-ink-secondary">
                    {new Date(a.slot_start).toLocaleString()} · {a.patient_code}
                  </p>
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5">
            <div className="flex items-center justify-between border-b border-clinical-border pb-2.5">
              <h2 className="font-display text-sm font-bold text-forest-teal">
                Recent Consultations
              </h2>
              {isVerified ? (
                <Link
                  href="/dashboard/doctor/consultations"
                  className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
                >
                  Open
                </Link>
              ) : (
                <span className="text-xs text-ink-muted">Locked</span>
              )}
            </div>
            {overview.recent_consultations.length === 0 ? (
              <p className="text-xs text-ink-muted">No consultations recorded yet.</p>
            ) : (
              overview.recent_consultations.slice(0, 4).map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-clinical-border bg-soft-bg p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-forest-teal">{c.patient_name}</p>
                    <Badge
                      tone={c.status === "COMPLETED" ? "emerald" : "amber"}
                      label={c.status}
                    />
                  </div>
                  <p className="mt-0.5 text-ink-secondary">
                    {c.diagnosis ?? c.chief_complaint ?? "Evaluation"}
                  </p>
                </div>
              ))
            )}
          </GlassCard>

          <GlassCard className="space-y-3 p-5">
            <div className="flex items-center justify-between border-b border-clinical-border pb-2.5">
              <h2 className="font-display text-sm font-bold text-forest-teal">
                Assigned Camps &amp; Alerts
              </h2>
              <Link
                href="/dashboard/doctor/camps"
                className="text-xs font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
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
                  className="rounded-xl border border-clinical-border bg-soft-bg p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-forest-teal">{camp.title}</p>
                    <Badge tone="cyan" label={camp.station_label} />
                  </div>
                  <p className="mt-0.5 text-ink-secondary">
                    {camp.location_name} · {camp.registered_count} registered
                  </p>
                </div>
              ))
            )}
            <Link
              href="/dashboard/doctor/notifications"
              className="flex items-center justify-between rounded-xl border border-clinical-border bg-mint-surface px-3 py-2.5 text-xs text-forest-teal transition hover:border-brand-turquoise"
            >
              <span className="flex items-center gap-2 font-medium">
                <Bell className="h-3.5 w-3.5 text-brand-turquoise" />
                Unread Clinical Notifications
              </span>
              <span className="font-mono font-bold">{overview.unread_notifications}</span>
            </Link>
          </GlassCard>
        </div>
      ) : null}
    </CommandCenterShell>
  );
}
