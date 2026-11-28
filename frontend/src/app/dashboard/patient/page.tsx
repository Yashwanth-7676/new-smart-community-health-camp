"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  Compass,
  FileHeart,
  Pill,
  RefreshCw,
  Stethoscope,
  UserCircle,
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
import { fetchPatientOverview } from "@/services/patient.service";
import type { PatientOverview } from "@/types/patient";

export default function PatientOverviewPage() {
  const { pushToast } = useToast();
  const [overview, setOverview] = useState<PatientOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchPatientOverview();
      setOverview(data);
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

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <GlassCard variant="floating" className="p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge label="PERSONAL HEALTH PORTAL" tone="cyan" dot />
              {overview ? (
                <Badge label={`ID: ${overview.patient_code}`} tone="blue" />
              ) : null}
            </div>
            <h1 className="text-page-title">
              Welcome back, {overview?.full_name ?? "Patient"}
            </h1>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Stay ahead with preventive checkups, manage your camp appointments, and
              access your encrypted medical summaries and clinician prescriptions in one
              secure place.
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

        <div className="mt-6 grid gap-4 border-t border-white/10 pt-5 sm:grid-cols-2">
          <ProgressBar
            label="Profile Completion"
            value={overview?.profile_completion_percent ?? 0}
            tone="cyan"
          />
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-obsidian/70 px-4 py-3 text-xs">
            {overview?.next_appointment_camp && overview.next_appointment_slot ? (
              <div>
                <p className="font-semibold text-neon-cyan">Next Appointment</p>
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
              className="text-xs font-semibold text-neon-cyan hover:underline"
            >
              Manage
            </Link>
          </div>
        </div>
      </GlassCard>

      {errorMsg ? (
        <Alert variant="error" title="Overview Unavailable" description={errorMsg} />
      ) : null}

      {/* 5 Real Overview KPI Cards */}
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
                className="glass-control flex min-h-[52px] items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-ink-primary transition hover:border-neon-cyan/50 hover:text-neon-cyan"
              >
                <Icon className="h-4 w-4 shrink-0 text-neon-cyan" />
                <span>{action.label}</span>
              </Link>
            );
          })}
        </div>
      </GlassCard>
    </div>
  );
}
