"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Stethoscope,
  Users,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchOrganizerCamps } from "@/services/organizer.service";
import {
  cancelScheduledAppointment,
  fetchOrganizerCampScheduleOverview,
  updateAppointmentLifecycle,
} from "@/services/scheduling.service";
import type { OrganizerCampItem } from "@/types/organizer";
import type { OrganizerCampScheduleOverviewResponse } from "@/types/scheduling";

export function OrganizerScheduleWorkspace() {
  const { pushToast } = useToast();
  const [camps, setCamps] = useState<OrganizerCampItem[]>([]);
  const [selectedCampId, setSelectedCampId] = useState("");
  const [overview, setOverview] = useState<OrganizerCampScheduleOverviewResponse | null>(
    null
  );
  const [loading, setLoading] = useState(true);

  const loadCamps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchOrganizerCamps({ page_size: 40 });
      setCamps(res.items);
      setSelectedCampId((prev) => prev || res.items[0]?.id || "");
    } catch (err) {
      pushToast({
        title: "Failed to load organizer camps",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const loadSchedule = useCallback(
    async (campId: string) => {
      if (!campId) return;
      try {
        const res = await fetchOrganizerCampScheduleOverview(campId);
        setOverview(res);
      } catch (err) {
        pushToast({
          title: "Failed to load camp scheduling metrics",
          description: extractApiErrorMessage(err),
          tone: "error",
        });
      }
    },
    [pushToast]
  );

  useEffect(() => {
    void loadCamps();
  }, [loadCamps]);

  useEffect(() => {
    if (selectedCampId) {
      void loadSchedule(selectedCampId);
    }
  }, [selectedCampId, loadSchedule]);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neon-cyan">
            Camp Scheduling Intelligence
          </p>
          <h1 className="mt-1 text-page-title">Camp Appointment &amp; Doctor Coverage</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Monitor open vs booked slots, doctor schedules, no-shows, and schedule
            conflicts across your camps.
          </p>
        </div>

        <div className="w-full sm:w-80">
          <Select
            label="Select Health Camp"
            value={selectedCampId}
            onChange={(e) => setSelectedCampId(e.target.value)}
            options={camps.map((c) => ({
              value: c.id,
              label: `${c.title} (${c.city})`,
            }))}
          />
        </div>
      </div>

      {!overview ? (
        <EmptyState
          icon={<CalendarClock className="h-6 w-6" />}
          title="No Camps Found"
          description="Create or select an active health camp to inspect doctor coverage and appointment utilization."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <GlassCard className="p-4">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span>Booked / Available Slots</span>
                <CalendarClock className="h-4 w-4 text-neon-cyan" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
                {overview.booked_slots_count} / {overview.available_slots_count}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {overview.total_appointments} total records
              </p>
            </GlassCard>

            <GlassCard className="p-4">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span>Confirmed &amp; Checked-In</span>
                <Users className="h-4 w-4 text-electric-blue" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
                {overview.confirmed_count + overview.checked_in_count}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {overview.checked_in_count} checked in at gate
              </p>
            </GlassCard>

            <GlassCard className="p-4">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span>Completed Visits</span>
                <CheckCircle2 className="h-4 w-4 text-clinical-emerald" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
                {overview.completed_count}
              </p>
            </GlassCard>

            <GlassCard className="p-4">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span>Cancelled / No-Show</span>
                <XCircle className="h-4 w-4 text-triage-amber" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-ink-primary">
                {overview.cancelled_count} / {overview.no_show_count}
              </p>
            </GlassCard>
          </div>

          {overview.conflicts.length > 0 ? (
            <div className="rounded-xl border border-triage-amber/40 bg-triage-amber/10 p-4 text-xs text-amber-100">
              <p className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="h-4 w-4 text-triage-amber" />
                Doctor Scheduling Conflicts Detected
              </p>
              {overview.conflicts.map((c, idx) => (
                <p key={idx} className="mt-1 text-ink-secondary">
                  {c.detail}
                </p>
              ))}
            </div>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-12">
            <GlassCard className="space-y-3 p-5 lg:col-span-5">
              <h2 className="font-display text-base font-semibold text-ink-primary">
                Doctor Schedule Coverage
              </h2>
              {overview.doctor_coverage.length === 0 ? (
                <p className="text-xs text-ink-secondary">
                  No doctors assigned to this camp yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {overview.doctor_coverage.map((doc) => (
                    <div
                      key={doc.doctor_user_id}
                      className="rounded-xl border border-white/10 bg-obsidian/60 p-3.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="flex items-center gap-1.5 font-semibold text-ink-primary">
                          <Stethoscope className="h-3.5 w-3.5 text-neon-cyan" />
                          <span>Dr. {doc.doctor_name}</span>
                        </p>
                        {doc.has_conflict ? (
                          <Badge label="Conflict" tone="crimson" />
                        ) : (
                          <Badge label="Clear" tone="emerald" />
                        )}
                      </div>
                      <p className="mt-1 text-ink-secondary">
                        {doc.specialization ?? "General Practice"} ·{" "}
                        {doc.booked_slots_count} booked / {doc.available_slots_count} open
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>

            <GlassCard className="space-y-3 p-5 lg:col-span-7">
              <h2 className="font-display text-base font-semibold text-ink-primary">
                Camp Appointment Schedule (Non-Clinical View)
              </h2>
              {overview.appointments.length === 0 ? (
                <p className="text-xs text-ink-secondary">
                  No appointments scheduled for this camp yet.
                </p>
              ) : (
                <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                  {overview.appointments.map((appt) => (
                    <div
                      key={appt.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-obsidian/60 p-3 text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-neon-cyan">
                            {appt.appointment_reference}
                          </span>
                          <Badge label={appt.lifecycle_state} tone="info" />
                        </div>
                        <p className="mt-1 font-medium text-ink-primary">
                          {appt.patient_name} → Dr. {appt.doctor_name ?? "Assigned"}
                        </p>
                        <p className="text-ink-muted">
                          {new Date(appt.slot_start).toLocaleString()}
                        </p>
                      </div>
                      {["CONFIRMED", "CHECKED_IN"].includes(appt.lifecycle_state) ? (
                        <div className="flex gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              await updateAppointmentLifecycle(
                                appt.id,
                                "NO_SHOW",
                                "Marked by camp organizer"
                              );
                              await loadSchedule(selectedCampId);
                            }}
                          >
                            Mark No-Show
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={async () => {
                              await cancelScheduledAppointment(
                                appt.id,
                                "Schedule change by organizer"
                              );
                              await loadSchedule(selectedCampId);
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>
          </div>
        </>
      )}
    </div>
  );
}
