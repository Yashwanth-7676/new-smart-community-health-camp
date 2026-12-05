"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, KeyRound, Users } from "lucide-react";
import { PaginationControls } from "@/components/admin/PaginationControls";
import { Badge } from "@/components/data-display/Badge";
import { DataTable, type TableColumn } from "@/components/data-display/DataTable";
import { ConfirmDialog, Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  fetchAdminPatients,
  resetPatientPasswordByAdmin,
  updateAdminUserStatus,
} from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type {
  AccountStatus,
  AdminPasswordResetResponse,
  AdminPatientItem,
} from "@/types/auth";

export default function AdminPatientsPage() {
  const { pushToast } = useToast();
  const [patients, setPatients] = useState<AdminPatientItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AccountStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [confirmTarget, setConfirmTarget] = useState<AdminPatientItem | null>(null);
  const [resetTarget, setResetTarget] = useState<AdminPatientItem | null>(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [issuedPassword, setIssuedPassword] = useState<AdminPasswordResetResponse | null>(
    null
  );
  const [copied, setCopied] = useState(false);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminPatients({
        search,
        status_filter: statusFilter,
        page,
        page_size: 10,
      });
      setPatients(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load patients",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, page, pushToast]);

  useEffect(() => {
    void loadPatients();
  }, [loadPatients]);

  const handleToggleStatus = async () => {
    if (!confirmTarget) return;
    const nextStatus =
      confirmTarget.account_status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
    try {
      await updateAdminUserStatus(confirmTarget.user_id, nextStatus);
      pushToast({
        title: `${confirmTarget.full_name} updated`,
        description: `Account status set to ${nextStatus}`,
        tone: "info",
      });
      await loadPatients();
    } catch (err) {
      pushToast({
        title: "Status update failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleResetPassword = async () => {
    if (!resetTarget) return;
    setResetLoading(true);
    try {
      const result = await resetPatientPasswordByAdmin(resetTarget.user_id);
      setResetTarget(null);
      setCopied(false);
      setIssuedPassword(result);
      pushToast({
        title: "Temporary password generated",
        description: `Share the one-time password securely with ${result.full_name}.`,
        tone: "info",
      });
    } catch (err) {
      pushToast({
        title: "Password reset failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setResetLoading(false);
    }
  };

  const handleCopyTempPassword = async () => {
    if (!issuedPassword) return;
    try {
      await navigator.clipboard.writeText(issuedPassword.temporary_password);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast({
        title: "Copy failed",
        description: "Please copy the temporary password manually.",
        tone: "warning",
      });
    }
  };

  const columns: TableColumn<AdminPatientItem>[] = [
    {
      key: "code",
      header: "Patient ID",
      render: (p) => (
        <span className="font-mono text-xs text-neon-cyan">{p.patient_code}</span>
      ),
    },
    {
      key: "name",
      header: "Name",
      render: (p) => (
        <div>
          <p className="font-semibold text-ink-primary">{p.full_name}</p>
          <p className="font-mono text-[11px] text-ink-muted">{p.email}</p>
        </div>
      ),
    },
    { key: "city", header: "City", render: (p) => p.city ?? "—" },
    {
      key: "appts",
      header: "Appointments",
      render: (p) => <span className="font-mono">{p.appointment_count}</span>,
    },
    {
      key: "status",
      header: "Account Status",
      render: (p) => (
        <Badge
          label={p.account_status}
          tone={
            p.account_status === "ACTIVE"
              ? "emerald"
              : p.account_status === "SUSPENDED"
                ? "crimson"
                : "amber"
          }
          dot
        />
      ),
    },
    {
      key: "action",
      header: "Action",
      align: "right",
      render: (p) => (
        <div className="flex items-center justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setResetTarget(p)}
          >
            <KeyRound className="h-3.5 w-3.5 mr-1" />
            Reset Password
          </Button>
          <Button
            size="sm"
            variant={p.account_status === "SUSPENDED" ? "outline" : "danger"}
            onClick={() => setConfirmTarget(p)}
          >
            {p.account_status === "SUSPENDED" ? "Activate" : "Suspend"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Patient Directory</h1>
        <p className="text-sm text-ink-secondary">
          Administrative oversight with strict clinical privacy (private medical records
          are hidden by policy).
        </p>
      </div>

      <GlassCard className="grid gap-4 p-5 sm:grid-cols-2">
        <Input
          label="Search patients"
          placeholder="Name, email, patient code, or city..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Filter by account status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as AccountStatus | "");
            setPage(1);
          }}
          placeholder="All statuses"
          options={[
            { value: "ACTIVE", label: "Active" },
            { value: "PENDING_VERIFICATION", label: "Pending Verification" },
            { value: "SUSPENDED", label: "Suspended" },
          ]}
        />
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : patients.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="No Patients Found"
          description="Registered patient profiles will appear here."
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={patients}
            rowKey={(p) => p.user_id}
            caption="Patient directory"
          />
          <PaginationControls
            page={page}
            totalPages={totalPages}
            totalItems={total}
            onPageChange={setPage}
          />
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={() => void handleToggleStatus()}
        title={
          confirmTarget?.account_status === "SUSPENDED"
            ? "Activate Patient Account?"
            : "Suspend Patient Account?"
        }
        description={`Confirm account status update for ${confirmTarget?.full_name ?? ""}.`}
        confirmLabel={
          confirmTarget?.account_status === "SUSPENDED" ? "Activate" : "Suspend"
        }
        danger={confirmTarget?.account_status !== "SUSPENDED"}
      />

      <ConfirmDialog
        open={Boolean(resetTarget)}
        onClose={() => {
          if (!resetLoading) setResetTarget(null);
        }}
        onConfirm={() => void handleResetPassword()}
        title="Reset Patient Password?"
        description={`Generate a one-time temporary password for ${resetTarget?.full_name ?? ""} (${resetTarget?.email ?? ""})? All existing sessions will be revoked and the patient will be required to change their password at next login.`}
        confirmLabel={resetLoading ? "Resetting..." : "Generate Temporary Password"}
      />

      <Dialog
        open={Boolean(issuedPassword)}
        onClose={() => setIssuedPassword(null)}
        title="One-Time Temporary Password"
        description={
          issuedPassword
            ? `Issued for ${issuedPassword.full_name} (${issuedPassword.email}).`
            : undefined
        }
        footer={
          <Button onClick={() => setIssuedPassword(null)}>
            I have shared this password
          </Button>
        }
      >
        {issuedPassword && (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              <strong>Shown only once:</strong> Copy and deliver this temporary password
              securely. Once you close this dialog, it cannot be retrieved again. The
              patient will be required to set a new password immediately after signing in.
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-slate-950/70 px-3 py-2.5">
              <code className="font-mono text-sm font-semibold tracking-wide text-neon-cyan select-all">
                {issuedPassword.temporary_password}
              </code>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleCopyTempPassword()}
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 mr-1 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 mr-1" />
                    Copy
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
