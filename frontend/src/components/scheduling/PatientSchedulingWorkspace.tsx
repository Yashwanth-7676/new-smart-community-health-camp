"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  BellRing,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Compass,
  History,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  Stethoscope,
  Trash2,
} from "lucide-react";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchPatientCamps } from "@/services/patient.service";
import {
  acceptWaitlistOffer,
  cancelScheduledAppointment,
  createScheduledAppointment,
  fetchGeneratedSlots,
  fetchPatientWaitlist,
  fetchScheduledAppointmentDetail,
  fetchScopedAppointments,
  joinPatientWaitlist,
  leavePatientWaitlist,
  rescheduleScheduledAppointment,
} from "@/services/scheduling.service";
import type { PatientCampItem } from "@/types/patient";
import type {
  AppointmentLifecycleState,
  GeneratedSlotItem,
  ScheduledAppointmentDetailResponse,
  ScheduledAppointmentItem,
  SlotGenerationResponse,
  WaitlistEntryItem,
} from "@/types/scheduling";

const LIFECYCLE_TONE: Record<AppointmentLifecycleState, BadgeTone> = {
  REQUESTED: "amber",
  CONFIRMED: "cyan",
  CHECKED_IN: "blue",
  IN_PROGRESS: "info",
  COMPLETED: "emerald",
  CANCELLED: "crimson",
  NO_SHOW: "crimson",
  RESCHEDULED: "neutral",
};

const CONGESTION_TONE: Record<"LOW" | "MODERATE" | "HIGH", BadgeTone> = {
  LOW: "emerald",
  MODERATE: "amber",
  HIGH: "crimson",
};

export function PatientSchedulingWorkspace() {
  const searchParams = useSearchParams();
  const { pushToast } = useToast();

  const [appointments, setAppointments] = useState<ScheduledAppointmentItem[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntryItem[]>([]);
  const [camps, setCamps] = useState<PatientCampItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("UPCOMING");

  // Booking Modal State
  const [bookOpen, setBookOpen] = useState(() => searchParams.get("book") === "1");
  const [selectedCampId, setSelectedCampId] = useState(
    () => searchParams.get("camp") ?? ""
  );
  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [slotBundle, setSlotBundle] = useState<SlotGenerationResponse | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<GeneratedSlotItem | null>(null);
  const [bookingReason, setBookingReason] = useState("");
  const [busy, setBusy] = useState(false);

  // Waitlist form inside Booking dialog
  const [waitlistDate, setWaitlistDate] = useState(() =>
    new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10)
  );
  const [waitlistTime, setWaitlistTime] = useState("");

  // Cancel / Reschedule / Detail Modals
  const [cancelTarget, setCancelTarget] = useState<ScheduledAppointmentItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [reschedTarget, setReschedTarget] = useState<ScheduledAppointmentItem | null>(
    null
  );
  const [reschedSlots, setReschedSlots] = useState<GeneratedSlotItem[]>([]);
  const [reschedChosenSlot, setReschedChosenSlot] = useState("");
  const [reschedReason, setReschedReason] = useState("");
  const [detailModal, setDetailModal] =
    useState<ScheduledAppointmentDetailResponse | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [appts, wl, campPage] = await Promise.all([
        fetchScopedAppointments(),
        fetchPatientWaitlist(),
        fetchPatientCamps({ page_size: 40 }),
      ]);
      setAppointments(appts);
      setWaitlist(wl);
      setCamps(campPage.items);
      setSelectedCampId((prev) => prev || campPage.items[0]?.id || "");
    } catch (err) {
      pushToast({
        title: "Failed to load scheduling data",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const loadSlots = useCallback(async () => {
    if (!selectedCampId) return;
    setSlotsLoading(true);
    setSelectedSlot(null);
    try {
      const res = await fetchGeneratedSlots({
        campId: selectedCampId,
        doctorUserId: selectedDoctorId || undefined,
        targetDate: selectedDate || undefined,
        fallbackLegacy: true,
      });
      setSlotBundle(res);
    } catch (err) {
      pushToast({
        title: "Could not load available slots",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSlotsLoading(false);
    }
  }, [pushToast, selectedCampId, selectedDate, selectedDoctorId]);

  useEffect(() => {
    if (bookOpen && selectedCampId) {
      void loadSlots();
    }
  }, [bookOpen, selectedCampId, selectedDoctorId, selectedDate, loadSlots]);

  const handleConfirmBooking = async () => {
    if (!selectedSlot) return;
    setBusy(true);
    try {
      const created = await createScheduledAppointment({
        camp_id: selectedSlot.camp_id,
        doctor_user_id: selectedSlot.doctor_user_id,
        slot_start: selectedSlot.slot_start,
        reason: bookingReason.trim() || undefined,
      });
      pushToast({
        title: "Appointment Confirmed",
        description: `Ref ${created.appointment_reference} booked with Dr. ${created.doctor_name ?? "Physician"}.`,
        tone: "success",
      });
      setBookOpen(false);
      setSelectedSlot(null);
      setBookingReason("");
      await loadOverview();
    } catch (err) {
      pushToast({
        title: "Booking Failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleJoinWaitlist = async () => {
    if (!selectedCampId || !waitlistDate) return;
    setBusy(true);
    try {
      await joinPatientWaitlist({
        camp_id: selectedCampId,
        desired_date: waitlistDate,
        doctor_user_id: selectedDoctorId || null,
        preferred_start_time: waitlistTime || null,
        reason: bookingReason.trim() || undefined,
      });
      pushToast({
        title: "Added to Waitlist",
        description: "You will be notified immediately if an opening appears.",
        tone: "info",
      });
      await loadOverview();
    } catch (err) {
      pushToast({
        title: "Waitlist Error",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    try {
      await cancelScheduledAppointment(
        cancelTarget.id,
        cancelReason.trim() || "Cancelled by patient"
      );
      pushToast({ title: "Appointment cancelled", tone: "info" });
      setCancelTarget(null);
      setCancelReason("");
      await loadOverview();
    } catch (err) {
      pushToast({
        title: "Cancellation blocked",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const openRescheduleDialog = async (appt: ScheduledAppointmentItem) => {
    setReschedTarget(appt);
    setReschedChosenSlot("");
    setReschedReason("");
    try {
      const res = await fetchGeneratedSlots({
        campId: appt.camp_id,
        doctorUserId: appt.doctor_user_id ?? undefined,
        fallbackLegacy: true,
      });
      setReschedSlots(res.slots);
    } catch (err) {
      pushToast({
        title: "Failed to load replacement slots",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleConfirmReschedule = async () => {
    if (!reschedTarget || !reschedChosenSlot) return;
    setBusy(true);
    try {
      const updated = await rescheduleScheduledAppointment(reschedTarget.id, {
        new_slot_start: reschedChosenSlot,
        reason: reschedReason.trim() || "Patient schedule adjustment",
      });
      pushToast({
        title: "Appointment Rescheduled",
        description: `New Reference: ${updated.appointment_reference}`,
        tone: "success",
      });
      setReschedTarget(null);
      await loadOverview();
    } catch (err) {
      pushToast({
        title: "Reschedule failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const selectedCamp = useMemo(
    () => camps.find((c) => c.id === selectedCampId) ?? null,
    [camps, selectedCampId]
  );

  const filteredAppointments = useMemo(() => {
    if (activeTab === "UPCOMING") {
      return appointments.filter((a) =>
        ["REQUESTED", "CONFIRMED", "CHECKED_IN", "IN_PROGRESS"].includes(
          a.lifecycle_state
        )
      );
    }
    if (activeTab === "COMPLETED") {
      return appointments.filter((a) => a.lifecycle_state === "COMPLETED");
    }
    if (activeTab === "CANCELLED") {
      return appointments.filter((a) =>
        ["CANCELLED", "RESCHEDULED", "NO_SHOW"].includes(a.lifecycle_state)
      );
    }
    return appointments;
  }, [activeTab, appointments]);

  const activeOffers = useMemo(
    () => waitlist.filter((w) => w.status === "OFFERED"),
    [waitlist]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neon-cyan">
            Intelligent Healthcare Scheduling
          </p>
          <h1 className="mt-1 text-page-title">My Appointments &amp; Smart Booking</h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Book verified doctor time slots, manage reschedules cleanly, and track
            waitlist slot offers.
          </p>
        </div>

        <Button
          variant="primary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => setBookOpen(true)}
        >
          Book Appointment
        </Button>
      </div>

      {/* Pending Waitlist Offers Banner */}
      {activeOffers.length > 0 ? (
        <div className="space-y-2">
          {activeOffers.map((offer) => (
            <GlassCard
              key={offer.id}
              className="flex flex-wrap items-center justify-between gap-3 border border-clinical-emerald/45 bg-clinical-emerald/10 p-4"
            >
              <div className="flex items-center gap-3 text-xs">
                <BellRing className="h-5 w-5 text-clinical-emerald" />
                <div>
                  <p className="font-semibold text-ink-primary">
                    Waitlist Slot Offered — {offer.camp_title}
                  </p>
                  <p className="text-ink-secondary">
                    {offer.offered_slot_start
                      ? new Date(offer.offered_slot_start).toLocaleString()
                      : ""}{" "}
                    with Dr. {offer.doctor_name ?? "Physician"}
                    {offer.offer_expires_at
                      ? ` · Expires ${new Date(offer.offer_expires_at).toLocaleTimeString()}`
                      : ""}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  loading={busy}
                  onClick={async () => {
                    await acceptWaitlistOffer(offer.id);
                    pushToast({
                      title: "Waitlist offer confirmed",
                      tone: "success",
                    });
                    await loadOverview();
                  }}
                >
                  Confirm Booking
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await leavePatientWaitlist(offer.id);
                    await loadOverview();
                  }}
                >
                  Decline
                </Button>
              </div>
            </GlassCard>
          ))}
        </div>
      ) : null}

      <Tabs
        layoutGroupId="patient-sched-tabs"
        activeId={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: "UPCOMING", label: "Upcoming" },
          { id: "ALL", label: `All (${appointments.length})` },
          { id: "COMPLETED", label: "Completed" },
          { id: "CANCELLED", label: "Cancelled & Rescheduled" },
          { id: "WAITLIST", label: `Waitlist (${waitlist.length})` },
        ]}
      />

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : activeTab === "WAITLIST" ? (
        waitlist.length === 0 ? (
          <EmptyState
            icon={<Clock className="h-5 w-5" />}
            title="No Waitlist Entries"
            description="If a doctor's day is fully booked, you can join the controlled waitlist from the booking dialog."
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {waitlist.map((wl) => (
              <GlassCard key={wl.id} className="space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <Badge
                    label={wl.status}
                    tone={wl.status === "OFFERED" ? "emerald" : "cyan"}
                  />
                  <span className="text-xs text-ink-muted">
                    Desired: {wl.desired_date}
                  </span>
                </div>
                <p className="font-display text-base font-semibold text-ink-primary">
                  {wl.camp_title}
                </p>
                <p className="text-xs text-ink-secondary">
                  Doctor: {wl.doctor_name ?? "Any Available Camp Physician"}
                  {wl.preferred_start_time
                    ? ` · Preferred ${wl.preferred_start_time}`
                    : ""}
                </p>
                {wl.status === "WAITING" ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    leftIcon={<Trash2 className="h-3.5 w-3.5 text-rose-300" />}
                    onClick={async () => {
                      await leavePatientWaitlist(wl.id);
                      await loadOverview();
                    }}
                  >
                    Leave Waitlist
                  </Button>
                ) : null}
              </GlassCard>
            ))}
          </div>
        )
      ) : filteredAppointments.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-6 w-6" />}
          title="No Appointments Here"
          description="Select an eligible community camp and verified doctor slot to schedule your visit."
          action={
            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => setBookOpen(true)}
            >
              Schedule Appointment
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredAppointments.map((appt) => (
            <GlassCard key={appt.id} className="flex flex-col justify-between p-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge
                    label={appt.lifecycle_state}
                    tone={LIFECYCLE_TONE[appt.lifecycle_state]}
                    dot
                  />
                  <span className="font-mono text-xs text-neon-cyan">
                    {appt.appointment_reference}
                  </span>
                </div>

                <div>
                  <h2 className="font-display text-lg font-semibold text-ink-primary">
                    {appt.camp_title}
                  </h2>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-secondary">
                    <Stethoscope className="h-3.5 w-3.5 text-neon-cyan" />
                    <span>
                      Dr. {appt.doctor_name ?? "Assigned Physician"}
                      {appt.doctor_specialization
                        ? ` · ${appt.doctor_specialization}`
                        : ""}
                    </span>
                  </p>
                </div>

                <div className="space-y-1 text-xs text-ink-secondary">
                  <p className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 text-electric-blue" />
                    <span>
                      {new Date(appt.slot_start).toLocaleString()} –{" "}
                      {new Date(appt.slot_end).toLocaleTimeString()}
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-neon-cyan" />
                    <span>
                      {appt.location_name}, {appt.city}
                    </span>
                  </p>
                </div>

                {appt.cancellation_reason ? (
                  <p className="rounded-lg border border-critical-crimson/30 bg-critical-crimson/10 px-3 py-1.5 text-xs text-rose-200">
                    Note: {appt.cancellation_reason}
                  </p>
                ) : null}
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-4">
                <Button
                  size="sm"
                  variant="ghost"
                  leftIcon={<History className="h-3.5 w-3.5" />}
                  onClick={async () => {
                    const det = await fetchScheduledAppointmentDetail(appt.id);
                    setDetailModal(det);
                  }}
                >
                  History
                </Button>
                {appt.can_reschedule ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void openRescheduleDialog(appt)}
                  >
                    Reschedule
                  </Button>
                ) : null}
                {appt.can_cancel ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      setCancelTarget(appt);
                      setCancelReason("");
                    }}
                  >
                    Cancel
                  </Button>
                ) : null}
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      {/* Intelligent Booking Modal */}
      <Dialog
        open={bookOpen}
        onClose={() => setBookOpen(false)}
        title="Intelligent Appointment Booking"
        description="Pick an eligible camp, inspect real-time doctor openings, or accept a deterministic scheduling recommendation."
        className="max-w-3xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setBookOpen(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!selectedSlot}
              onClick={handleConfirmBooking}
            >
              Confirm Booking
            </Button>
          </>
        }
      >
        <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label="Health Camp"
              value={selectedCampId}
              onChange={(e) => {
                setSelectedCampId(e.target.value);
                setSelectedDoctorId("");
                setSelectedDate("");
              }}
              options={camps.map((c) => ({
                value: c.id,
                label: `${c.title} (${c.city})`,
              }))}
            />
            <Select
              label="Doctor (Optional)"
              value={selectedDoctorId}
              onChange={(e) => setSelectedDoctorId(e.target.value)}
              options={[
                { value: "", label: "All Assigned Verified Doctors" },
                ...(selectedCamp?.assigned_doctors ?? []).map((d) => ({
                  value: d.doctor_user_id,
                  label: `${d.full_name} (${d.specialization})`,
                })),
              ]}
            />
            <Input
              label="Filter Date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>

          {/* Interactive Calendar Date Chips */}
          {slotBundle && slotBundle.available_dates.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-ink-muted">Available Dates:</span>
              <Button
                size="sm"
                variant={selectedDate === "" ? "primary" : "outline"}
                onClick={() => setSelectedDate("")}
              >
                All Dates
              </Button>
              {slotBundle.available_dates.map((d) => (
                <Button
                  key={d}
                  size="sm"
                  variant={selectedDate === d ? "primary" : "outline"}
                  onClick={() => setSelectedDate(d)}
                >
                  {d}
                </Button>
              ))}
            </div>
          ) : null}

          {/* Deterministic Recommendations Bar */}
          {slotBundle?.recommendations.earliest_slot ? (
            <div className="rounded-xl border border-neon-cyan/30 bg-electric-blue/10 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-neon-cyan">
                  <Sparkles className="h-4 w-4" />
                  <span>
                    Earliest Opening:{" "}
                    {new Date(
                      slotBundle.recommendations.earliest_slot.slot_start
                    ).toLocaleString()}{" "}
                    · Dr. {slotBundle.recommendations.earliest_slot.doctor_name}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setSelectedSlot(slotBundle.recommendations.earliest_slot)
                  }
                >
                  Pick Earliest
                </Button>
              </div>
              {slotBundle.recommendations.nearby_camps.length > 0 ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-ink-secondary">
                  <Compass className="h-3.5 w-3.5 text-electric-blue" />
                  <span>
                    Also open nearby:{" "}
                    {slotBundle.recommendations.nearby_camps
                      .map((nc) => `${nc.camp_title} (${nc.available_count})`)
                      .join(", ")}
                  </span>
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Time Slot Grid */}
          {slotsLoading ? (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          ) : !slotBundle || slotBundle.slots.length === 0 ? (
            <div className="space-y-3 rounded-xl border border-dashed border-white/15 bg-obsidian/60 p-4">
              <p className="text-sm font-semibold text-ink-primary">
                No Open Slots for This Selection
              </p>
              <p className="text-xs text-ink-secondary">
                Join the controlled waitlist below to receive a manual confirmation offer
                if a cancellation opens a spot.
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <Input
                  label="Desired Date"
                  type="date"
                  value={waitlistDate}
                  onChange={(e) => setWaitlistDate(e.target.value)}
                />
                <Input
                  label="Preferred HH:MM (Optional)"
                  placeholder="09:30"
                  value={waitlistTime}
                  onChange={(e) => setWaitlistTime(e.target.value)}
                />
                <div className="flex items-end">
                  <Button
                    variant="secondary"
                    className="w-full"
                    loading={busy}
                    onClick={handleJoinWaitlist}
                  >
                    Join Waitlist
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3">
              {slotBundle.slots.map((slot) => {
                const isSelected =
                  selectedSlot?.slot_start === slot.slot_start &&
                  selectedSlot?.doctor_user_id === slot.doctor_user_id;
                return (
                  <button
                    key={`${slot.doctor_user_id}-${slot.slot_start}`}
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                    className={`rounded-xl border p-3 text-left transition-all ${
                      isSelected
                        ? "border-neon-cyan bg-electric-blue/25 shadow-blue-glow"
                        : "border-white/10 bg-obsidian/60 hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-neon-cyan">
                        {new Date(slot.slot_start).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <Badge
                        label={`${slot.congestion_level} load`}
                        tone={CONGESTION_TONE[slot.congestion_level]}
                      />
                    </div>
                    <p className="mt-1 text-xs font-medium text-ink-primary">
                      {slot.doctor_name}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {new Date(slot.slot_start).toLocaleDateString()} ·{" "}
                      {slot.duration_minutes}m
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {selectedSlot ? (
            <div className="space-y-3 rounded-xl border border-clinical-emerald/35 bg-clinical-emerald/10 p-3.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4 text-clinical-emerald" />
                <span>
                  Review Booking: {selectedSlot.doctor_name} on{" "}
                  {new Date(selectedSlot.slot_start).toLocaleString()} at{" "}
                  {selectedSlot.camp_title}
                </span>
              </div>
              <Input
                label="Visit Reason (Optional)"
                placeholder="Preventive screening follow-up"
                value={bookingReason}
                onChange={(e) => setBookingReason(e.target.value)}
              />
            </div>
          ) : null}
        </div>
      </Dialog>

      {/* Cancel Dialog */}
      <Dialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel Appointment?"
        description={`Appointment ${cancelTarget?.appointment_reference ?? ""} history will be preserved cleanly.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelTarget(null)}>
              Keep Appointment
            </Button>
            <Button variant="danger" loading={busy} onClick={handleConfirmCancel}>
              Confirm Cancellation
            </Button>
          </>
        }
      >
        <Textarea
          label="Cancellation Reason (Optional)"
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
        />
      </Dialog>

      {/* Reschedule Dialog */}
      <Dialog
        open={Boolean(reschedTarget)}
        onClose={() => setReschedTarget(null)}
        title="Reschedule Appointment"
        description={`Choose a new open slot for ${reschedTarget?.camp_title ?? ""}.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReschedTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!reschedChosenSlot}
              onClick={handleConfirmReschedule}
            >
              Confirm Reschedule
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="Replacement Available Slot"
            value={reschedChosenSlot}
            onChange={(e) => setReschedChosenSlot(e.target.value)}
            placeholder="Select open slot..."
            options={reschedSlots.map((s) => ({
              value: s.slot_start,
              label: `${new Date(s.slot_start).toLocaleString()} — ${s.doctor_name}`,
            }))}
          />
          <Input
            label="Rescheduling Note"
            placeholder="Travel delay or schedule conflict"
            value={reschedReason}
            onChange={(e) => setReschedReason(e.target.value)}
          />
        </div>
      </Dialog>

      {/* Immutable History Modal */}
      <Dialog
        open={Boolean(detailModal)}
        onClose={() => setDetailModal(null)}
        title={`Appointment History · ${detailModal?.appointment_reference ?? ""}`}
        footer={
          <Button variant="primary" onClick={() => setDetailModal(null)}>
            Close
          </Button>
        }
      >
        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1 text-xs">
          {detailModal?.history.map((h) => (
            <div
              key={h.id}
              className="rounded-xl border border-white/10 bg-obsidian/60 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-neon-cyan">
                  {h.action} ({h.to_state})
                </span>
                <span className="text-ink-muted">
                  {new Date(h.created_at).toLocaleString()}
                </span>
              </div>
              {h.reason ? (
                <p className="mt-1 italic text-ink-secondary">“{h.reason}”</p>
              ) : null}
            </div>
          ))}
        </div>
      </Dialog>
    </div>
  );
}
