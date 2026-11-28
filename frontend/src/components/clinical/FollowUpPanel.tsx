"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { BellRing, CalendarClock, CheckCircle2, Plus } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { EmptyState } from "@/components/feedback/States";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import type { FollowUpItem, FollowUpStatus } from "@/types/clinical";

interface FollowUpPanelProps {
  followUps: FollowUpItem[];
  roleMode: "DOCTOR" | "PATIENT";
  saving?: boolean;
  onCreate?: (payload: {
    category: string;
    follow_up_date: string;
    instructions: string;
    send_reminder: boolean;
  }) => Promise<void>;
  onSendReminder?: (followUpId: string) => Promise<void>;
  onUpdateStatus?: (followUpId: string, status: FollowUpStatus) => Promise<void>;
  patientAppointments?: Array<{ id: string; camp_title: string; slot_start: string }>;
  onLinkAppointment?: (followUpId: string, appointmentId: string) => Promise<void>;
}

const STATUS_TONE: Record<FollowUpStatus, "amber" | "cyan" | "emerald" | "neutral"> = {
  PENDING: "amber",
  SCHEDULED: "cyan",
  COMPLETED: "emerald",
  CANCELLED: "neutral",
};

export function FollowUpPanel({
  followUps,
  roleMode,
  saving = false,
  onCreate,
  onSendReminder,
  onUpdateStatus,
  patientAppointments = [],
  onLinkAppointment,
}: FollowUpPanelProps) {
  const [category, setCategory] = useState("Clinical Follow-Up");
  const [followUpDate, setFollowUpDate] = useState("");
  const [instructions, setInstructions] = useState("");
  const [selectedApptByFu, setSelectedApptByFu] = useState<Record<string, string>>({});

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onCreate || !followUpDate || instructions.trim().length < 3) return;
    await onCreate({
      category: category.trim() || "Clinical Follow-Up",
      follow_up_date: followUpDate,
      instructions: instructions.trim(),
      send_reminder: true,
    });
    setFollowUpDate("");
    setInstructions("");
  };

  return (
    <GlassCard className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5 text-amber-300" />
          <h3 className="font-display text-base font-semibold text-ink-primary">
            Structured Follow-Up Tracking
          </h3>
        </div>
        <Badge label={`${followUps.length} plans`} tone="amber" />
      </div>

      {roleMode === "DOCTOR" && onCreate && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-xl border border-amber-500/20 bg-navy-900/60 p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Follow-Up Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. Blood Pressure Check, Lab Review"
              required
            />
            <Input
              label="Recommended Target Date"
              type="date"
              value={followUpDate}
              onChange={(e) => setFollowUpDate(e.target.value)}
              required
            />
          </div>
          <Textarea
            label="Clinical Follow-Up Instructions"
            rows={2}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="Specific clinical milestones, repeat labs, or red-flag symptoms..."
            required
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-ink-muted">
              Notifies patient safely without auto-booking slots until confirmed by
              patient.
            </p>
            <Button
              type="submit"
              size="sm"
              loading={saving}
              leftIcon={<Plus className="h-4 w-4" />}
            >
              Add Follow-Up Plan
            </Button>
          </div>
        </form>
      )}

      {followUps.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-5 w-5" />}
          title="No Follow-Up Recommendations"
          description="Follow-up dates, monitoring goals, and booking links appear here when prescribed."
        />
      ) : (
        <div className="space-y-3">
          {followUps.map((fu) => (
            <div
              key={fu.id}
              className="space-y-2.5 rounded-xl border border-white/10 bg-navy-900/50 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-cyan-300">
                    {fu.follow_up_reference}
                  </span>
                  <Badge label={fu.category} tone="blue" />
                  <Badge label={fu.status} tone={STATUS_TONE[fu.status]} />
                </div>
                <span className="font-mono text-xs text-amber-300">
                  Target: {new Date(fu.follow_up_date).toLocaleDateString()}
                </span>
              </div>

              <p className="text-sm text-ink-primary">{fu.instructions}</p>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                <span>
                  {fu.doctor_name ?? "Clinician"} · {fu.camp_title ?? "Community Health"}
                  {fu.reminder_sent_at
                    ? ` · Reminder sent ${new Date(fu.reminder_sent_at).toLocaleDateString()}`
                    : ""}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {roleMode === "DOCTOR" && onSendReminder && (
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<BellRing className="h-3.5 w-3.5" />}
                      onClick={() => void onSendReminder(fu.id)}
                    >
                      Send Reminder
                    </Button>
                  )}
                  {onUpdateStatus && fu.status !== "COMPLETED" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      onClick={() => void onUpdateStatus(fu.id, "COMPLETED")}
                    >
                      Mark Completed
                    </Button>
                  )}
                </div>
              </div>

              {roleMode === "PATIENT" &&
                fu.status === "PENDING" &&
                !fu.linked_appointment_id && (
                  <div className="flex flex-wrap items-end gap-2 rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-3">
                    {patientAppointments.length > 0 && onLinkAppointment && (
                      <>
                        <div className="min-w-[210px] flex-1">
                          <Select
                            label="Link Booked Appointment"
                            value={selectedApptByFu[fu.id] ?? ""}
                            onChange={(e) =>
                              setSelectedApptByFu((prev) => ({
                                ...prev,
                                [fu.id]: e.target.value,
                              }))
                            }
                            options={[
                              { value: "", label: "Select an upcoming appointment..." },
                              ...patientAppointments.map((a) => ({
                                value: a.id,
                                label: `${a.camp_title} (${new Date(a.slot_start).toLocaleDateString()})`,
                              })),
                            ]}
                          />
                        </div>
                        <Button
                          size="sm"
                          disabled={!selectedApptByFu[fu.id]}
                          onClick={() =>
                            void onLinkAppointment(fu.id, selectedApptByFu[fu.id])
                          }
                        >
                          Link Appointment
                        </Button>
                      </>
                    )}
                    <Link href="/dashboard/patient/appointments">
                      <Button size="sm" variant="secondary">
                        Book New Appointment
                      </Button>
                    </Link>
                  </div>
                )}
            </div>
          ))}
        </div>
      )}
    </GlassCard>
  );
}
