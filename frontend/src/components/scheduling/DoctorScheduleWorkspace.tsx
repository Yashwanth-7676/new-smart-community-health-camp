"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  Plus,
  Trash2,
} from "lucide-react";
import { Badge, type BadgeTone } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button, IconButton } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchDoctorCamps } from "@/services/doctor.service";
import {
  createDoctorAvailabilityException,
  createDoctorWeeklyAvailability,
  deleteDoctorAvailabilityException,
  deleteDoctorWeeklyAvailability,
  fetchDoctorCalendarSchedule,
  updateAppointmentLifecycle,
} from "@/services/scheduling.service";
import type { DoctorCampSummary } from "@/types/doctor";
import type {
  AppointmentLifecycleState,
  AvailabilityExceptionType,
  DoctorScheduleCalendarResponse,
} from "@/types/scheduling";

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const LIFE_TONE: Record<AppointmentLifecycleState, BadgeTone> = {
  REQUESTED: "amber",
  CONFIRMED: "cyan",
  CHECKED_IN: "blue",
  IN_PROGRESS: "info",
  COMPLETED: "emerald",
  CANCELLED: "crimson",
  NO_SHOW: "crimson",
  RESCHEDULED: "neutral",
};

export function DoctorScheduleWorkspace() {
  const { pushToast } = useToast();
  const [schedule, setSchedule] = useState<DoctorScheduleCalendarResponse | null>(null);
  const [camps, setCamps] = useState<DoctorCampSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [sectionTab, setSectionTab] = useState("calendar");
  const [calendarView, setCalendarView] = useState<"DAILY" | "WEEKLY" | "MONTHLY">(
    "WEEKLY"
  );
  const [anchorDate, setAnchorDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  // Weekly Shift Form
  const [weekCampId, setWeekCampId] = useState("");
  const [dayOfWeek, setDayOfWeek] = useState("0");
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("13:00");
  const [durationMins, setDurationMins] = useState("30");
  const [breakStart, setBreakStart] = useState("");
  const [breakEnd, setBreakEnd] = useState("");
  const [timezoneName, setTimezoneName] = useState("UTC");

  // Exception / Leave Form
  const [excCampId, setExcCampId] = useState("");
  const [excDate, setExcDate] = useState(() =>
    new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10)
  );
  const [excType, setExcType] = useState<AvailabilityExceptionType>("LEAVE");
  const [excStart, setExcStart] = useState("");
  const [excEnd, setExcEnd] = useState("");
  const [excReason, setExcReason] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [schedRes, campList] = await Promise.all([
        fetchDoctorCalendarSchedule(),
        fetchDoctorCamps(),
      ]);
      setSchedule(schedRes);
      setCamps(campList);
    } catch (err) {
      pushToast({
        title: "Failed to load schedule",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddWeekly = async () => {
    setSaving(true);
    try {
      await createDoctorWeeklyAvailability({
        camp_id: weekCampId || null,
        day_of_week: Number(dayOfWeek),
        start_time: startTime,
        end_time: endTime,
        slot_duration_minutes: Number(durationMins) || 30,
        break_start_time: breakStart || null,
        break_end_time: breakEnd || null,
        timezone_name: timezoneName || "UTC",
      });
      pushToast({ title: "Weekly availability saved", tone: "success" });
      await loadData();
    } catch (err) {
      pushToast({
        title: "Invalid or overlapping shift",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddException = async () => {
    setSaving(true);
    try {
      await createDoctorAvailabilityException({
        camp_id: excCampId || null,
        exception_date: excDate,
        exception_type: excType,
        start_time: excStart || null,
        end_time: excEnd || null,
        reason: excReason.trim() || undefined,
      });
      pushToast({ title: "Schedule exception recorded", tone: "success" });
      setExcReason("");
      await loadData();
    } catch (err) {
      pushToast({
        title: "Could not add exception",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const visibleAppointments = useMemo(() => {
    if (!schedule) return [];
    const base = new Date(`${anchorDate}T00:00:00Z`);
    return schedule.appointments.filter((a) => {
      const s = new Date(a.slot_start);
      if (calendarView === "DAILY") {
        return a.slot_start.slice(0, 10) === anchorDate;
      }
      if (calendarView === "WEEKLY") {
        const diffDays = (s.getTime() - base.getTime()) / (24 * 3600 * 1000);
        return diffDays >= -1 && diffDays <= 7;
      }
      return (
        s.getUTCMonth() === base.getUTCMonth() &&
        s.getUTCFullYear() === base.getUTCFullYear()
      );
    });
  }, [anchorDate, calendarView, schedule]);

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
            Clinical Scheduling &amp; Availability
          </p>
          <h1 className="mt-1 text-page-title">
            Doctor Schedule &amp; Availability Rules
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Configure weekly working hours, break windows, leave dates, and inspect your
            daily/weekly/monthly appointment calendar.
          </p>
        </div>
      </div>

      {/* Conflict Alert Strip */}
      {schedule && schedule.conflicts.length > 0 ? (
        <div
          role="alert"
          className="space-y-1.5 rounded-2xl border border-triage-amber/45 bg-triage-amber/10 p-4 text-xs text-amber-100"
        >
          <div className="flex items-center gap-2 font-semibold text-amber-200">
            <AlertTriangle className="h-4 w-4 text-triage-amber" />
            <span>{schedule.conflicts.length} Schedule Conflict Alert(s) Detected</span>
          </div>
          {schedule.conflicts.map((c, idx) => (
            <p key={idx} className="text-ink-secondary">
              {c.detail} ({new Date(c.slot_start).toLocaleString()})
            </p>
          ))}
        </div>
      ) : null}

      <Tabs
        layoutGroupId="doctor-sched-tabs"
        activeId={sectionTab}
        onChange={setSectionTab}
        tabs={[
          {
            id: "calendar",
            label: `Schedule Calendar (${schedule?.appointments.length ?? 0})`,
            icon: <Calendar className="h-3.5 w-3.5" />,
          },
          {
            id: "weekly",
            label: `Weekly Shifts & Breaks (${schedule?.availability.weekly_rules.length ?? 0})`,
            icon: <CalendarClock className="h-3.5 w-3.5" />,
          },
          {
            id: "exceptions",
            label: `Leave & Date Exceptions (${schedule?.availability.exceptions.length ?? 0})`,
            icon: <Clock className="h-3.5 w-3.5" />,
          },
        ]}
      />

      {sectionTab === "calendar" ? (
        <GlassCard className="space-y-4 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex gap-2">
              {(["DAILY", "WEEKLY", "MONTHLY"] as const).map((v) => (
                <Button
                  key={v}
                  size="sm"
                  variant={calendarView === v ? "primary" : "outline"}
                  onClick={() => setCalendarView(v)}
                >
                  {v.charAt(0) + v.slice(1).toLowerCase()}
                </Button>
              ))}
            </div>
            <div className="w-48">
              <Input
                label="Reference Date"
                type="date"
                value={anchorDate}
                onChange={(e) => setAnchorDate(e.target.value)}
              />
            </div>
          </div>

          {visibleAppointments.length === 0 ? (
            <EmptyState
              icon={<Calendar className="h-5 w-5" />}
              title={`No Appointments in ${calendarView.toLowerCase()} Window`}
              description="Adjust the reference date or view all appointments across your assigned health camps."
            />
          ) : (
            <div className="space-y-2.5">
              {visibleAppointments.map((appt) => (
                <div
                  key={appt.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/60 p-3.5 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-neon-cyan">
                        {appt.appointment_reference}
                      </span>
                      <Badge
                        label={appt.lifecycle_state}
                        tone={LIFE_TONE[appt.lifecycle_state]}
                        dot
                      />
                      <Badge
                        label={`Check-In: ${appt.attendance_status}`}
                        tone="neutral"
                      />
                    </div>
                    <p className="text-sm font-semibold text-ink-primary">
                      {appt.patient_name}
                      {appt.patient_code ? ` (${appt.patient_code})` : ""}
                    </p>
                    <p className="text-ink-secondary">
                      {new Date(appt.slot_start).toLocaleString()} · {appt.camp_title}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {["CONFIRMED", "CHECKED_IN"].includes(appt.lifecycle_state) ? (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={async () => {
                          await updateAppointmentLifecycle(appt.id, "IN_PROGRESS");
                          await loadData();
                        }}
                      >
                        Start Consultation
                      </Button>
                    ) : null}
                    {appt.lifecycle_state === "IN_PROGRESS" ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                        onClick={async () => {
                          await updateAppointmentLifecycle(appt.id, "COMPLETED");
                          await loadData();
                        }}
                      >
                        Complete
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      ) : null}

      {sectionTab === "weekly" ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <GlassCard className="space-y-3 p-5 lg:col-span-5">
            <h2 className="font-display text-base font-semibold text-ink-primary">
              Add Weekly Recurring Shift
            </h2>
            <Select
              label="Camp Scope"
              value={weekCampId}
              onChange={(e) => setWeekCampId(e.target.value)}
              options={[
                { value: "", label: "All Assigned Camps" },
                ...camps.map((c) => ({ value: c.id, label: c.title })),
              ]}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <Select
                label="Day of Week"
                value={dayOfWeek}
                onChange={(e) => setDayOfWeek(e.target.value)}
                options={DAYS.map((d, idx) => ({
                  value: String(idx),
                  label: d,
                }))}
              />
              <Input
                label="Slot Duration (mins)"
                type="number"
                min={10}
                max={120}
                value={durationMins}
                onChange={(e) => setDurationMins(e.target.value)}
              />
              <Input
                label="Working Start (HH:MM)"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
              <Input
                label="Working End (HH:MM)"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
              <Input
                label="Break Start (Optional)"
                placeholder="11:30"
                value={breakStart}
                onChange={(e) => setBreakStart(e.target.value)}
              />
              <Input
                label="Break End (Optional)"
                placeholder="12:00"
                value={breakEnd}
                onChange={(e) => setBreakEnd(e.target.value)}
              />
            </div>
            <Input
              label="IANA Timezone"
              value={timezoneName}
              onChange={(e) => setTimezoneName(e.target.value)}
            />
            <Button
              variant="primary"
              className="w-full"
              loading={saving}
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={handleAddWeekly}
            >
              Save Weekly Rule
            </Button>
          </GlassCard>

          <GlassCard className="space-y-3 p-5 lg:col-span-7">
            <h2 className="font-display text-base font-semibold text-ink-primary">
              Configured Weekly Rules
            </h2>
            {(schedule?.availability.weekly_rules.length ?? 0) === 0 ? (
              <EmptyState
                icon={<CalendarClock className="h-5 w-5" />}
                title="No Weekly Shifts Configured"
                description="Add your recurring working windows and optional breaks to enable intelligent patient slot generation."
              />
            ) : (
              <div className="space-y-2.5">
                {schedule?.availability.weekly_rules.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/60 p-3.5 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge label={DAYS[r.day_of_week]} tone="cyan" />
                        <span className="font-mono font-semibold text-ink-primary">
                          {r.start_time} – {r.end_time} ({r.timezone_name})
                        </span>
                        <Badge
                          label={`${r.slot_duration_minutes}m slots`}
                          tone="neutral"
                        />
                      </div>
                      <p className="mt-1 text-ink-secondary">
                        {r.camp_title ?? "All Assigned Camps"}
                        {r.break_start_time && r.break_end_time
                          ? ` · Break ${r.break_start_time}–${r.break_end_time}`
                          : ""}
                      </p>
                    </div>
                    <IconButton
                      aria-label="Delete rule"
                      variant="danger"
                      size="sm"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={async () => {
                        await deleteDoctorWeeklyAvailability(r.id);
                        await loadData();
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      ) : null}

      {sectionTab === "exceptions" ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <GlassCard className="space-y-3 p-5 lg:col-span-5">
            <h2 className="font-display text-base font-semibold text-ink-primary">
              Add Leave / Break / Custom Date Override
            </h2>
            <Select
              label="Exception Type"
              value={excType}
              onChange={(e) => setExcType(e.target.value as AvailabilityExceptionType)}
              options={[
                { value: "LEAVE", label: "Full / Partial Leave" },
                { value: "UNAVAILABLE", label: "Unavailable Date" },
                { value: "BREAK", label: "Specific Date Break" },
                { value: "CUSTOM_HOURS", label: "Custom Camp Hours Override" },
              ]}
            />
            <Input
              label="Date"
              type="date"
              value={excDate}
              onChange={(e) => setExcDate(e.target.value)}
            />
            <Select
              label="Camp Scope"
              value={excCampId}
              onChange={(e) => setExcCampId(e.target.value)}
              options={[
                { value: "", label: "All Camps" },
                ...camps.map((c) => ({ value: c.id, label: c.title })),
              ]}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                label="Start HH:MM (Optional for Leave)"
                placeholder="12:00"
                value={excStart}
                onChange={(e) => setExcStart(e.target.value)}
              />
              <Input
                label="End HH:MM"
                placeholder="13:00"
                value={excEnd}
                onChange={(e) => setExcEnd(e.target.value)}
              />
            </div>
            <Input
              label="Reason"
              placeholder="Hospital rotation / clinical briefing"
              value={excReason}
              onChange={(e) => setExcReason(e.target.value)}
            />
            <Button
              variant="primary"
              className="w-full"
              loading={saving}
              onClick={handleAddException}
            >
              Record Exception
            </Button>
          </GlassCard>

          <GlassCard className="space-y-3 p-5 lg:col-span-7">
            <h2 className="font-display text-base font-semibold text-ink-primary">
              Active Exceptions &amp; Leave Dates
            </h2>
            {(schedule?.availability.exceptions.length ?? 0) === 0 ? (
              <EmptyState
                icon={<Clock className="h-5 w-5" />}
                title="No Exceptions Scheduled"
                description="Mark leave dates, unavailability blocks, or special date overrides here."
              />
            ) : (
              <div className="space-y-2.5">
                {schedule?.availability.exceptions.map((exc) => (
                  <div
                    key={exc.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-obsidian/60 p-3.5 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge
                          label={exc.exception_type}
                          tone={exc.exception_type === "CUSTOM_HOURS" ? "cyan" : "amber"}
                        />
                        <span className="font-mono font-semibold text-ink-primary">
                          {exc.exception_date}
                          {exc.start_time && exc.end_time
                            ? ` (${exc.start_time}–${exc.end_time})`
                            : " (All Day)"}
                        </span>
                      </div>
                      {exc.reason ? (
                        <p className="mt-1 text-ink-secondary">{exc.reason}</p>
                      ) : null}
                    </div>
                    <IconButton
                      aria-label="Delete exception"
                      variant="danger"
                      size="sm"
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={async () => {
                        await deleteDoctorAvailabilityException(exc.id);
                        await loadData();
                      }}
                    />
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      ) : null}
    </div>
  );
}
