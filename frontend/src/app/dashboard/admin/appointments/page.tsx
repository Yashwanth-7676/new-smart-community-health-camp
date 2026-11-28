"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarCheck, CalendarClock, CalendarX2, CheckCircle2 } from "lucide-react";
import { PaginationControls } from "@/components/admin/PaginationControls";
import { Badge } from "@/components/data-display/Badge";
import { DataTable, type TableColumn } from "@/components/data-display/DataTable";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { StatCard } from "@/components/ui/Cards";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { fetchAdminAppointments, updateAdminAppointment } from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type {
  AppointmentOverviewResponse,
  AppointmentStatus,
  AppointmentSummaryItem,
  AttendanceStatus,
} from "@/types/auth";

export default function AdminAppointmentsPage() {
  const { pushToast } = useToast();
  const [data, setData] = useState<AppointmentOverviewResponse | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);

  const [selectedAppt, setSelectedAppt] = useState<AppointmentSummaryItem | null>(null);
  const [nextStatus, setNextStatus] = useState<AppointmentStatus>("UPCOMING");
  const [nextAttendance, setNextAttendance] = useState<AttendanceStatus>("REGISTERED");

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminAppointments({
        search,
        status_filter: statusFilter,
        date_from: dateFrom,
        date_to: dateTo,
        page,
        page_size: 10,
      });
      setData(res);
    } catch (err) {
      pushToast({
        title: "Failed to load appointments",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, dateFrom, dateTo, page, pushToast]);

  useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  const handleUpdate = async () => {
    if (!selectedAppt) return;
    try {
      await updateAdminAppointment(selectedAppt.id, {
        status: nextStatus,
        attendance_status: nextAttendance,
      });
      pushToast({ title: "Appointment attendance updated", tone: "success" });
      setSelectedAppt(null);
      await loadAppointments();
    } catch (err) {
      pushToast({
        title: "Update failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const columns: TableColumn<AppointmentSummaryItem>[] = [
    {
      key: "patient",
      header: "Patient",
      render: (a) => (
        <div>
          <p className="font-semibold text-ink-primary">{a.patient_name}</p>
          <p className="font-mono text-[11px] text-neon-cyan">{a.patient_code}</p>
        </div>
      ),
    },
    {
      key: "camp",
      header: "Health Camp",
      render: (a) => <span className="text-xs text-ink-primary">{a.camp_title}</span>,
    },
    {
      key: "doctor",
      header: "Assigned Doctor",
      render: (a) => a.doctor_name ?? "Unassigned",
    },
    {
      key: "slot",
      header: "Date & Time",
      render: (a) => (
        <span className="font-mono text-xs text-ink-secondary">
          {new Date(a.slot_start).toLocaleString()}
        </span>
      ),
    },
    {
      key: "status",
      header: "Appointment",
      render: (a) => (
        <Badge
          label={a.status}
          tone={
            a.status === "COMPLETED"
              ? "emerald"
              : a.status === "CANCELLED"
                ? "crimson"
                : "cyan"
          }
          dot
        />
      ),
    },
    {
      key: "attendance",
      header: "Attendance",
      render: (a) => <Badge label={a.attendance_status} tone="blue" />,
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      render: (a) => (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            setSelectedAppt(a);
            setNextStatus(a.status);
            setNextAttendance(a.attendance_status);
          }}
        >
          Manage
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Appointments &amp; Attendance</h1>
        <p className="text-sm text-ink-secondary">
          Oversight of scheduled camp slots and check-in attendance status.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Appointments"
          value={String(data?.total_count ?? 0)}
          icon={<CalendarClock className="h-4 w-4" />}
        />
        <StatCard
          label="Upcoming"
          value={String(data?.upcoming_count ?? 0)}
          icon={<CalendarCheck className="h-4 w-4" />}
        />
        <StatCard
          label="Completed"
          value={String(data?.completed_count ?? 0)}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <StatCard
          label="Cancelled"
          value={String(data?.cancelled_count ?? 0)}
          icon={<CalendarX2 className="h-4 w-4" />}
        />
      </div>

      <GlassCard className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Search patient or camp"
          placeholder="Name, patient code, camp..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as AppointmentStatus | "");
            setPage(1);
          }}
          placeholder="All statuses"
          options={[
            { value: "UPCOMING", label: "Upcoming" },
            { value: "COMPLETED", label: "Completed" },
            { value: "CANCELLED", label: "Cancelled" },
          ]}
        />
        <Input
          label="From date"
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(1);
          }}
        />
        <Input
          label="To date"
          type="date"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value);
            setPage(1);
          }}
        />
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-5 w-5" />}
          title="No Appointments Found"
          description="Scheduled camp appointments will appear here once patients book slots."
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={data.items}
            rowKey={(a) => a.id}
            caption="Appointments overview table"
          />
          <PaginationControls
            page={page}
            totalPages={data.total_pages}
            totalItems={data.total}
            onPageChange={setPage}
          />
        </>
      )}

      <Dialog
        open={Boolean(selectedAppt)}
        onClose={() => setSelectedAppt(null)}
        title={`Manage Appointment: ${selectedAppt?.patient_name ?? ""}`}
        description={selectedAppt?.camp_title}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSelectedAppt(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => void handleUpdate()}>
              Save Status
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Appointment Status"
            value={nextStatus}
            onChange={(e) => setNextStatus(e.target.value as AppointmentStatus)}
            options={[
              { value: "UPCOMING", label: "Upcoming" },
              { value: "COMPLETED", label: "Completed" },
              { value: "CANCELLED", label: "Cancelled" },
            ]}
          />
          <Select
            label="Attendance Status"
            value={nextAttendance}
            onChange={(e) => setNextAttendance(e.target.value as AttendanceStatus)}
            options={[
              { value: "REGISTERED", label: "Registered" },
              { value: "CHECKED_IN", label: "Checked In" },
              { value: "ATTENDED", label: "Attended" },
              { value: "MISSED", label: "Missed" },
              { value: "CANCELLED", label: "Cancelled" },
            ]}
          />
        </div>
      </Dialog>
    </div>
  );
}
