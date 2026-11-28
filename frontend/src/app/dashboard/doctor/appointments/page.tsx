"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  Stethoscope,
  UserCheck,
  XCircle,
} from "lucide-react";
import { PaginationControls } from "@/components/admin/PaginationControls";
import { Badge } from "@/components/data-display/Badge";
import { ConfirmDialog, Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchDoctorAppointments,
  updateDoctorAppointment,
} from "@/services/doctor.service";
import type { AppointmentStatus, AttendanceStatus } from "@/types/auth";
import type { DoctorAppointmentItem } from "@/types/doctor";

const STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "UPCOMING", label: "Upcoming" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

export default function DoctorAppointmentsPage() {
  const router = useRouter();
  const { pushToast } = useToast();

  const [items, setItems] = useState<DoctorAppointmentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | "">("");
  const [dateFilter, setDateFilter] = useState("");
  const [viewMode, setViewMode] = useState<"LIST" | "CALENDAR">("LIST");
  const [loading, setLoading] = useState(true);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const [rescheduleTarget, setRescheduleTarget] = useState<DoctorAppointmentItem | null>(
    null
  );
  const [newSlotValue, setNewSlotValue] = useState("");
  const [cancelTarget, setCancelTarget] = useState<DoctorAppointmentItem | null>(null);

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchDoctorAppointments({
        search,
        status_filter: statusFilter,
        date_filter: dateFilter || undefined,
        page,
        page_size: 12,
      });
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load appointments",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, dateFilter, page, pushToast]);

  useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, DoctorAppointmentItem[]>();
    for (const appt of items) {
      const dateKey = new Date(appt.slot_start).toLocaleDateString(undefined, {
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric",
      });
      const existing = groups.get(dateKey) ?? [];
      existing.push(appt);
      groups.set(dateKey, existing);
    }
    return Array.from(groups.entries());
  }, [items]);

  const handleAttendance = async (apptId: string, attendanceStatus: AttendanceStatus) => {
    setActionBusyId(apptId);
    try {
      await updateDoctorAppointment(apptId, {
        action: "CONFIRM_ATTENDANCE",
        attendance_status: attendanceStatus,
      });
      pushToast({
        title: `Attendance updated to ${attendanceStatus}`,
        tone: "success",
      });
      await loadAppointments();
    } catch (err) {
      pushToast({
        title: "Could not update attendance",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleStartConsultation = async (appt: DoctorAppointmentItem) => {
    setActionBusyId(appt.id);
    try {
      const updated = await updateDoctorAppointment(appt.id, {
        action: "START_CONSULTATION",
      });
      pushToast({ title: "Consultation started", tone: "success" });
      if (updated.consultation_id) {
        router.push(
          `/dashboard/doctor/consultations?consultationId=${updated.consultation_id}`
        );
      } else {
        await loadAppointments();
      }
    } catch (err) {
      pushToast({
        title: "Could not start consultation",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleReschedule = async () => {
    if (!rescheduleTarget || !newSlotValue) return;
    setActionBusyId(rescheduleTarget.id);
    try {
      const iso = new Date(newSlotValue).toISOString();
      await updateDoctorAppointment(rescheduleTarget.id, {
        action: "RESCHEDULE",
        new_slot_start: iso,
      });
      pushToast({ title: "Appointment rescheduled", tone: "success" });
      setRescheduleTarget(null);
      setNewSlotValue("");
      await loadAppointments();
    } catch (err) {
      pushToast({
        title: "Reschedule rejected",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setActionBusyId(cancelTarget.id);
    try {
      await updateDoctorAppointment(cancelTarget.id, { action: "CANCEL" });
      pushToast({ title: "Appointment cancelled", tone: "info" });
      setCancelTarget(null);
      await loadAppointments();
    } catch (err) {
      pushToast({
        title: "Cancellation failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-page-title">Assigned Appointments</h1>
          <p className="text-sm text-ink-secondary">
            Manage camp schedules, verify patient check-in, launch consultations, and
            track attendance.
          </p>
        </div>

        <Tabs
          layoutGroupId="doctor-appt-view"
          activeId={viewMode}
          onChange={(id) => setViewMode(id as "LIST" | "CALENDAR")}
          ariaLabel="Appointment layout view"
          tabs={[
            { id: "LIST", label: "Schedule List" },
            { id: "CALENDAR", label: "Calendar Agenda" },
          ]}
        />
      </div>

      <GlassCard className="p-4">
        <div className="grid gap-4 md:grid-cols-4">
          <div className="md:col-span-2">
            <Input
              label="Search appointments"
              placeholder="Patient name, code, camp title, or reason..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            label="Status Filter"
            options={STATUS_OPTIONS}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as AppointmentStatus | "");
              setPage(1);
            }}
          />
          <Input
            label="Date Filter"
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck className="h-5 w-5" />}
          title="No Assigned Appointments Match"
          description="Try clearing search/date filters, or check My Health Camps to see upcoming camp rosters."
        />
      ) : viewMode === "LIST" ? (
        <div className="space-y-4">
          {items.map((appt) => (
            <GlassCard key={appt.id} className="p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-bold text-ink-primary">
                      {appt.patient_name}
                    </h2>
                    <Badge tone="cyan" label={appt.patient_code} />
                    <Badge
                      tone={
                        appt.status === "COMPLETED"
                          ? "emerald"
                          : appt.status === "CANCELLED"
                            ? "crimson"
                            : "blue"
                      }
                      label={appt.status}
                    />
                    <Badge
                      tone="neutral"
                      label={`Attendance: ${appt.attendance_status}`}
                    />
                    {appt.consultation_status ? (
                      <Badge
                        tone="info"
                        label={`Consultation: ${appt.consultation_status}`}
                      />
                    ) : null}
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {appt.camp_title} · {appt.location_name}
                  </p>
                  <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                    <Clock className="h-3.5 w-3.5 text-neon-cyan" />
                    {new Date(appt.slot_start).toLocaleString()} –{" "}
                    {new Date(appt.slot_end).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    <span className="font-mono text-[11px] opacity-75">
                      · ID {appt.id.slice(0, 8)}
                    </span>
                  </p>
                  {appt.reason ? (
                    <p className="text-xs text-ink-secondary">
                      <span className="font-medium text-ink-primary">Reason: </span>
                      {appt.reason}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/dashboard/doctor/patients?patientId=${appt.patient_user_id}`}
                  >
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<UserCheck className="h-3.5 w-3.5" />}
                    >
                      Patient Workspace
                    </Button>
                  </Link>

                  {appt.status === "UPCOMING" ? (
                    <>
                      {appt.attendance_status === "REGISTERED" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          loading={actionBusyId === appt.id}
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                          onClick={() => handleAttendance(appt.id, "CHECKED_IN")}
                        >
                          Check In
                        </Button>
                      ) : null}

                      <Button
                        size="sm"
                        variant="primary"
                        loading={actionBusyId === appt.id}
                        leftIcon={<Stethoscope className="h-3.5 w-3.5" />}
                        onClick={() => handleStartConsultation(appt)}
                      >
                        {appt.consultation_id
                          ? "Open Consultation"
                          : "Start Consultation"}
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        leftIcon={<CalendarClock className="h-3.5 w-3.5" />}
                        onClick={() => {
                          setRescheduleTarget(appt);
                          setNewSlotValue(appt.slot_start.slice(0, 16));
                        }}
                      >
                        Reschedule
                      </Button>

                      <Button
                        size="sm"
                        variant="danger"
                        leftIcon={<XCircle className="h-3.5 w-3.5" />}
                        onClick={() => setCancelTarget(appt)}
                      >
                        Cancel
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {groupedByDate.map(([dateLabel, dayItems]) => (
            <GlassCard key={dateLabel} className="space-y-3 p-5">
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <h2 className="font-display text-sm font-bold text-neon-cyan">
                  {dateLabel}
                </h2>
                <Badge tone="blue" label={`${dayItems.length} slot(s)`} />
              </div>
              <div className="space-y-2.5">
                {dayItems.map((appt) => (
                  <div
                    key={appt.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-ink-primary">
                        {new Date(appt.slot_start).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        · {appt.patient_name}
                      </p>
                      <p className="text-ink-muted">{appt.camp_title}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        tone={appt.status === "COMPLETED" ? "emerald" : "cyan"}
                        label={appt.status}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleStartConsultation(appt)}
                      >
                        Open
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      <PaginationControls
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
      />

      <Dialog
        open={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title="Reschedule Assigned Appointment"
        description={
          rescheduleTarget
            ? `${rescheduleTarget.patient_name} · ${rescheduleTarget.camp_title}`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setRescheduleTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={actionBusyId === rescheduleTarget?.id}
              onClick={handleReschedule}
            >
              Confirm Reschedule
            </Button>
          </>
        }
      >
        <Input
          label="New Slot Start (Local Date & Time)"
          type="datetime-local"
          value={newSlotValue}
          onChange={(e) => setNewSlotValue(e.target.value)}
        />
      </Dialog>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
        title="Cancel Patient Appointment?"
        description="The patient will receive an immediate notification. This action cannot be undone."
        confirmLabel="Cancel Appointment"
        danger
      />
    </div>
  );
}
