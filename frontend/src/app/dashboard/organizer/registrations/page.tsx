"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardList, Download, XCircle } from "lucide-react";
import { PaginationControls } from "@/components/admin/PaginationControls";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { ConfirmDialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  exportCampRegistrationsCsv,
  fetchOrganizerCamps,
  fetchOrganizerRegistrations,
  updateOrganizerRegistrationStatus,
} from "@/services/organizer.service";
import type { OrganizerCampItem, OrganizerRegistrationItem } from "@/types/organizer";
import type { RegistrationStatus } from "@/types/patient";

const REG_STATUS_OPTIONS = [
  { value: "", label: "All Statuses" },
  { value: "REGISTERED", label: "Registered" },
  { value: "ATTENDED", label: "Attended" },
  { value: "CANCELLED", label: "Cancelled" },
];

export default function OrganizerRegistrationsPage() {
  const { pushToast } = useToast();
  const [camps, setCamps] = useState<OrganizerCampItem[]>([]);
  const [campId, setCampId] = useState("");
  const [statusFilter, setStatusFilter] = useState<RegistrationStatus | "">("");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [items, setItems] = useState<OrganizerRegistrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelTarget, setCancelTarget] = useState<OrganizerRegistrationItem | null>(
    null
  );

  useEffect(() => {
    fetchOrganizerCamps({ page_size: 50 })
      .then((res) => setCamps(res.items))
      .catch(() => {});
  }, []);

  const loadRegistrations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchOrganizerRegistrations({
        camp_id: campId || undefined,
        status_filter: statusFilter,
        search,
        date_from: dateFrom || undefined,
        page,
        page_size: 12,
      });
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load registrations",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [campId, statusFilter, search, dateFrom, page, pushToast]);

  useEffect(() => {
    void loadRegistrations();
  }, [loadRegistrations]);

  const handleExport = async () => {
    if (!campId) {
      pushToast({
        title: "Select a specific camp to export CSV",
        tone: "warning",
      });
      return;
    }
    try {
      await exportCampRegistrationsCsv(campId);
      pushToast({ title: "Operational registration CSV downloaded", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Export failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleCancelRegistration = async () => {
    if (!cancelTarget) return;
    try {
      await updateOrganizerRegistrationStatus(cancelTarget.registration_id, "CANCELLED");
      pushToast({ title: "Registration cancelled and patient notified", tone: "info" });
      setCancelTarget(null);
      await loadRegistrations();
    } catch (err) {
      pushToast({
        title: "Cancellation failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-page-title">Patient Camp Registrations</h1>
          <p className="text-sm text-ink-secondary">
            Operational registration tracking and capacity oversight across your camps.
          </p>
        </div>

        <Button
          size="sm"
          variant="secondary"
          disabled={!campId}
          leftIcon={<Download className="h-4 w-4" />}
          onClick={handleExport}
        >
          Export Camp CSV
        </Button>
      </div>

      <Alert
        variant="medical"
        title="Data-Minimized Operational View"
        description="To safeguard patient confidentiality, organizer views exclude clinical observations, diagnoses, prescriptions, and private medical records."
      />

      <GlassCard className="p-4">
        <div className="grid gap-4 md:grid-cols-4">
          <Input
            label="Search registrations"
            placeholder="Code, patient name, or camp..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Filter by Camp"
            placeholder="All Managed Camps"
            options={camps.map((c) => ({ value: c.id, label: c.title }))}
            value={campId}
            onChange={(e) => {
              setCampId(e.target.value);
              setPage(1);
            }}
          />
          <Select
            label="Registration Status"
            options={REG_STATUS_OPTIONS}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as RegistrationStatus | "");
              setPage(1);
            }}
          />
          <Input
            label="Registered Since"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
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
          icon={<ClipboardList className="h-5 w-5" />}
          title="No Registrations Found"
          description="Patient registrations for your camps will appear here."
        />
      ) : (
        <GlassCard className="overflow-x-auto p-2 sm:p-4">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-ink-muted">
                <th className="p-3 font-semibold uppercase tracking-wider">Reg Code</th>
                <th className="p-3 font-semibold uppercase tracking-wider">Patient</th>
                <th className="p-3 font-semibold uppercase tracking-wider">Camp</th>
                <th className="p-3 font-semibold uppercase tracking-wider">Registered</th>
                <th className="p-3 font-semibold uppercase tracking-wider">Status</th>
                <th className="p-3 font-semibold uppercase tracking-wider">Appt / Att</th>
                <th className="p-3 text-right font-semibold uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {items.map((row) => (
                <tr key={row.registration_id} className="hover:bg-white/[0.02]">
                  <td className="p-3 font-mono font-semibold text-neon-cyan">
                    {row.registration_code}
                  </td>
                  <td className="p-3">
                    <p className="font-semibold text-ink-primary">{row.patient_name}</p>
                    <p className="text-ink-muted">{row.patient_code}</p>
                  </td>
                  <td className="p-3 text-ink-secondary">{row.camp_title}</td>
                  <td className="p-3 text-ink-muted">
                    {new Date(row.registered_at).toLocaleDateString()}
                  </td>
                  <td className="p-3">
                    <Badge
                      tone={
                        row.status === "ATTENDED"
                          ? "emerald"
                          : row.status === "CANCELLED"
                            ? "crimson"
                            : "cyan"
                      }
                      label={row.status}
                    />
                  </td>
                  <td className="p-3 text-ink-muted">
                    {row.appointment_status
                      ? `${row.appointment_status} / ${row.attendance_status}`
                      : "Camp Pass Only"}
                  </td>
                  <td className="p-3 text-right">
                    {row.status === "REGISTERED" ? (
                      <Button
                        size="sm"
                        variant="danger"
                        leftIcon={<XCircle className="h-3.5 w-3.5" />}
                        onClick={() => setCancelTarget(row)}
                      >
                        Cancel
                      </Button>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </GlassCard>
      )}

      <PaginationControls
        page={page}
        totalPages={totalPages}
        totalItems={total}
        onPageChange={setPage}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancelRegistration}
        title="Cancel Patient Registration?"
        description="Cancelling this registration frees camp capacity and notifies the patient."
        confirmLabel="Confirm Cancellation"
        danger
      />
    </div>
  );
}
