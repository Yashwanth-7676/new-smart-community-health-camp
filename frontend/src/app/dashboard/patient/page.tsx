"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  Compass,
  FileHeart,
  Pill,
  QrCode,
  Stethoscope,
  UserCircle,
} from "lucide-react";
import {
  CommandCenterShell,
  type CommandCenterStatCardData,
  buildPatientCommandZones,
  resolvePatientNextStep,
  toPatientCampChoice,
} from "@/components/command-center";
import { ProgressBar } from "@/components/data-display/ProgressIndicators";
import { Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { StatCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchPatientAppointments,
  fetchPatientOverview,
  fetchPatientRegistrations,
} from "@/services/patient.service";
import type {
  PatientAppointmentItem,
  PatientOverview,
  PatientRegistrationItem,
} from "@/types/patient";

export default function PatientOverviewPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<PatientOverview | null>(null);
  const [registrations, setRegistrations] = useState<PatientRegistrationItem[]>([]);
  const [appointments, setAppointments] = useState<PatientAppointmentItem[]>([]);
  const [selectedRegId, setSelectedRegId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ov, regs, appts] = await Promise.all([
        fetchPatientOverview(),
        fetchPatientRegistrations().catch(() => [] as PatientRegistrationItem[]),
        fetchPatientAppointments("UPCOMING").catch(() => [] as PatientAppointmentItem[]),
      ]);
      setOverview(ov);
      const activeRegs = regs.filter((r) => r.status !== "CANCELLED");
      setRegistrations(activeRegs);
      setAppointments(appts);

      setSelectedRegId((prev) => {
        if (prev && activeRegs.some((r) => r.id === prev)) return prev;
        return activeRegs[0]?.id ?? "";
      });
    } catch (err) {
      const msg = extractApiErrorMessage(err);
      setErrorMsg(msg);
      pushToast({
        title: "Failed to load patient overview",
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

  const activeReg = useMemo(
    () => registrations.find((r) => r.id === selectedRegId) ?? registrations[0] ?? null,
    [registrations, selectedRegId]
  );

  const nextAppt = useMemo(() => {
    if (activeReg) {
      const match = appointments.find((a) => a.camp_id === activeReg.camp_id);
      if (match) return match;
    }
    return appointments[0] ?? null;
  }, [activeReg, appointments]);

  const nextStep = useMemo(
    () => resolvePatientNextStep(overview, activeReg, nextAppt),
    [activeReg, nextAppt, overview]
  );

  const zones = useMemo(
    () => buildPatientCommandZones({ overview, activeReg, nextAppt }),
    [activeReg, nextAppt, overview]
  );

  const floatingStats: CommandCenterStatCardData[] = useMemo(() => {
    const slotDate = nextAppt?.slot_start ?? overview?.next_appointment_slot ?? null;
    const unread = overview?.unread_notifications ?? 0;

    return [
      {
        id: "pat-float-appt",
        label: "Next Appointment",
        value: nextAppt?.camp_title ?? overview?.next_appointment_camp ?? "None Booked",
        statusLabel: slotDate
          ? new Date(slotDate).toLocaleDateString([], {
              month: "short",
              day: "numeric",
            })
          : "Explore Camps",
        tone: slotDate ? "cyan" : "blue",
        zoneId: "consultation",
        meta: slotDate
          ? new Date(slotDate).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })
          : undefined,
        icon: <CalendarClock className="h-3.5 w-3.5" />,
      },
      {
        id: "pat-float-reg",
        label: "Registration Status",
        value:
          activeReg?.status ??
          ((overview?.registered_camps ?? 0) > 0 ? "REGISTERED" : "NOT ENROLLED"),
        statusLabel:
          activeReg?.registration_code ?? `${overview?.registered_camps ?? 0} Active`,
        tone: activeReg?.status === "ATTENDED" ? "emerald" : activeReg ? "cyan" : "amber",
        zoneId: "registration",
        meta: activeReg?.queue_number ? `Token ${activeReg.queue_number}` : undefined,
        icon: <QrCode className="h-3.5 w-3.5" />,
      },
      {
        id: "pat-float-notif",
        label: "Notifications",
        value: String(unread),
        unit: unread === 1 ? "Unread" : "Alerts",
        statusLabel: unread > 0 ? "Actionable" : "All Read",
        tone: unread > 0 ? "amber" : "emerald",
        zoneId: "waiting",
        icon: <Bell className="h-3.5 w-3.5" />,
      },
    ];
  }, [activeReg, nextAppt, overview]);

  return (
    <CommandCenterShell
      badgeLabel={
        overview?.patient_code
          ? `PERSONAL HEALTH PORTAL · ${overview.patient_code}`
          : "PERSONAL HEALTH PORTAL"
      }
      badgeTone="mint"
      roleAccent="mint"
      title={`Welcome back, ${overview?.full_name ?? "Patient"}`}
      subtitle={`Next step: ${nextStep.title} — ${nextStep.guidance}`}
      loading={loading}
      hasData={Boolean(overview)}
      errorMsg={errorMsg}
      onRefresh={() => void loadOverview()}
      camps={registrations.map(toPatientCampChoice)}
      selectedCampId={activeReg?.id}
      onSelectCamp={setSelectedRegId}
      initialZone={nextStep.zoneId}
      zones={zones}
      floatingStats={floatingStats}
      headerActions={
        activeReg ? (
          <Link
            href={`/dashboard/patient/passes?registrationId=${activeReg.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-accent-mint/45 bg-electric-blue px-3.5 text-xs font-semibold text-white transition hover:bg-electric-blue/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-mint"
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open QR Pass</span>
          </Link>
        ) : (
          <Link
            href="/dashboard/patient/camps"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-accent-mint/45 bg-electric-blue px-3.5 text-xs font-semibold text-white transition hover:bg-electric-blue/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-mint"
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Find Health Camps</span>
          </Link>
        )
      }
    >
      {/* Profile Readiness Strip */}
      <GlassCard className="p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2 sm:items-center">
          <ProgressBar
            label="Profile Completion"
            value={overview?.profile_completion_percent ?? 0}
            tone="cyan"
          />
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/70 px-4 py-3 text-xs">
            {overview?.next_appointment_camp && overview.next_appointment_slot ? (
              <div>
                <p className="font-semibold text-accent-mint">Next Appointment</p>
                <p className="mt-0.5 text-ink-primary">
                  {overview.next_appointment_camp}
                </p>
                <p className="font-mono text-[11px] text-ink-muted">
                  {new Date(overview.next_appointment_slot).toLocaleString()}
                </p>
              </div>
            ) : (
              <div>
                <p className="font-semibold text-ink-primary">No Upcoming Slot</p>
                <p className="text-ink-muted">Explore active camps to book a checkup.</p>
              </div>
            )}
            <Link
              href="/dashboard/patient/appointments"
              className="shrink-0 text-xs font-semibold text-neon-cyan hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan"
            >
              Manage
            </Link>
          </div>
        </div>
      </GlassCard>

      {/* 5 Real Overview KPI Cards (Flat Glass) */}
      {loading && !overview ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <GlassCard key={i} className="space-y-3 p-5">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-16" />
            </GlassCard>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard
            label="Upcoming Appointments"
            value={String(overview?.upcoming_appointments ?? 0)}
            icon={<CalendarClock className="h-4 w-4" />}
          />
          <StatCard
            label="Registered Camps"
            value={String(overview?.registered_camps ?? 0)}
            icon={<ClipboardList className="h-4 w-4" />}
          />
          <StatCard
            label="Consultations"
            value={String(overview?.completed_consultations ?? 0)}
            icon={<Stethoscope className="h-4 w-4" />}
          />
          <StatCard
            label="Prescriptions"
            value={String(overview?.available_prescriptions ?? 0)}
            icon={<Pill className="h-4 w-4" />}
          />
          <StatCard
            label="Pending Requests"
            value={String(overview?.pending_appointment_requests ?? 0)}
            icon={<CalendarCheck className="h-4 w-4" />}
          />
        </div>
      )}

      {/* Quick Actions */}
      <GlassCard className="space-y-4">
        <h2 className="text-section-title">Quick Actions</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              label: "Find Health Camps",
              href: "/dashboard/patient/camps",
              icon: Compass,
            },
            {
              label: "Book Appointment",
              href: "/dashboard/patient/appointments?book=1",
              icon: CalendarClock,
            },
            {
              label: "View Medical Records",
              href: "/dashboard/patient/records",
              icon: FileHeart,
            },
            {
              label: "View Prescriptions",
              href: "/dashboard/patient/prescriptions",
              icon: Pill,
            },
            {
              label: "Update Profile",
              href: "/dashboard/patient/profile",
              icon: UserCircle,
            },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <Link
                key={action.href}
                href={action.href}
                className="glass-control flex min-h-[52px] items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-ink-primary transition hover:border-neon-cyan/50 hover:text-neon-cyan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan"
              >
                <Icon className="h-4 w-4 shrink-0 text-neon-cyan" aria-hidden="true" />
                <span>{action.label}</span>
              </Link>
            );
          })}
        </div>
      </GlassCard>
    </CommandCenterShell>
  );
}
