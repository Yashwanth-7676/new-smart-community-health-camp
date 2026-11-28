"use client";

import { useCallback, useEffect, useState } from "react";
import { Stethoscope } from "lucide-react";
import { PaginationControls } from "@/components/admin/PaginationControls";
import { Badge } from "@/components/data-display/Badge";
import { DataTable, type TableColumn } from "@/components/data-display/DataTable";
import { ConfirmDialog, Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  decideDoctorVerification,
  fetchAdminDoctors,
  updateAdminUserStatus,
} from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type { AdminDoctorItem, ApprovalStatus } from "@/types/auth";

export default function AdminDoctorsPage() {
  const { pushToast } = useToast();
  const [doctors, setDoctors] = useState<AdminDoctorItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [verificationFilter, setVerificationFilter] = useState<ApprovalStatus | "">("");
  const [loading, setLoading] = useState(true);

  const [reviewDoc, setReviewDoc] = useState<AdminDoctorItem | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [confirmSuspend, setConfirmSuspend] = useState<AdminDoctorItem | null>(null);

  const loadDoctors = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminDoctors({
        search,
        verification_status: verificationFilter,
        page,
        page_size: 10,
      });
      setDoctors(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load doctors",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, verificationFilter, page, pushToast]);

  useEffect(() => {
    void loadDoctors();
  }, [loadDoctors]);

  const handleDecision = async (decision: "APPROVED" | "REJECTED") => {
    if (!reviewDoc) return;
    try {
      await decideDoctorVerification(reviewDoc.user_id, decision, reviewNotes);
      pushToast({
        title: `Doctor ${decision.toLowerCase()}`,
        tone: decision === "APPROVED" ? "success" : "warning",
      });
      setReviewDoc(null);
      setReviewNotes("");
      await loadDoctors();
    } catch (err) {
      pushToast({
        title: "Verification decision failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleToggleAccount = async () => {
    if (!confirmSuspend) return;
    const next = confirmSuspend.account_status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
    try {
      await updateAdminUserStatus(confirmSuspend.user_id, next);
      pushToast({ title: `Doctor status updated to ${next}`, tone: "info" });
      await loadDoctors();
    } catch (err) {
      pushToast({
        title: "Update failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const columns: TableColumn<AdminDoctorItem>[] = [
    {
      key: "name",
      header: "Physician",
      render: (d) => (
        <div>
          <p className="font-semibold text-ink-primary">{d.full_name}</p>
          <p className="font-mono text-[11px] text-ink-muted">{d.email}</p>
        </div>
      ),
    },
    {
      key: "license",
      header: "License & Specialty",
      render: (d) => (
        <div>
          <p className="font-mono text-xs text-neon-cyan">{d.license_number}</p>
          <p className="text-xs text-ink-secondary">
            {d.specialization} · {d.qualifications}
          </p>
        </div>
      ),
    },
    {
      key: "camps",
      header: "Camps",
      render: (d) => <span className="font-mono">{d.assigned_camp_count}</span>,
    },
    {
      key: "verif",
      header: "Verification",
      render: (d) => (
        <Badge
          label={d.verification_status}
          tone={
            d.verification_status === "APPROVED"
              ? "emerald"
              : d.verification_status === "REJECTED"
                ? "crimson"
                : "amber"
          }
          dot
        />
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (d) => (
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setReviewDoc(d);
              setReviewNotes("");
            }}
          >
            Review
          </Button>
          <Button
            size="sm"
            variant={d.account_status === "SUSPENDED" ? "secondary" : "danger"}
            onClick={() => setConfirmSuspend(d)}
          >
            {d.account_status === "SUSPENDED" ? "Activate" : "Suspend"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Doctor Credential Management</h1>
        <p className="text-sm text-ink-secondary">
          Review medical licenses, qualifications, and camp assignment readiness.
        </p>
      </div>

      <GlassCard className="grid gap-4 p-5 sm:grid-cols-2">
        <Input
          label="Search doctors"
          placeholder="Name, email, license number, specialty..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Verification status"
          value={verificationFilter}
          onChange={(e) => {
            setVerificationFilter(e.target.value as ApprovalStatus | "");
            setPage(1);
          }}
          placeholder="All verification states"
          options={[
            { value: "PENDING", label: "Pending Review" },
            { value: "APPROVED", label: "Verified / Approved" },
            { value: "REJECTED", label: "Rejected" },
          ]}
        />
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : doctors.length === 0 ? (
        <EmptyState
          icon={<Stethoscope className="h-5 w-5" />}
          title="No Doctors Found"
          description="Doctor registrations will appear here for verification."
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={doctors}
            rowKey={(d) => d.user_id}
            caption="Doctors table"
          />
          <PaginationControls
            page={page}
            totalPages={totalPages}
            totalItems={total}
            onPageChange={setPage}
          />
        </>
      )}

      <Dialog
        open={Boolean(reviewDoc)}
        onClose={() => setReviewDoc(null)}
        title={`Credential Review: ${reviewDoc?.full_name ?? ""}`}
        description={`License ${reviewDoc?.license_number ?? ""} · ${reviewDoc?.qualifications ?? ""}`}
        footer={
          <>
            <Button variant="danger" onClick={() => void handleDecision("REJECTED")}>
              Reject Application
            </Button>
            <Button variant="primary" onClick={() => void handleDecision("APPROVED")}>
              Approve &amp; Verify
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-obsidian/70 p-3.5 text-xs text-ink-secondary">
            <p>
              Specialization:{" "}
              <strong className="text-ink-primary">{reviewDoc?.specialization}</strong>
            </p>
            <p className="mt-1">
              Document Ref:{" "}
              <span className="font-mono text-neon-cyan">
                {reviewDoc?.document_reference ?? "None provided"}
              </span>
            </p>
          </div>
          <Textarea
            label="Verification / Rejection Notes"
            placeholder="Optional verification remark or rejection reason..."
            value={reviewNotes}
            onChange={(e) => setReviewNotes(e.target.value)}
          />
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmSuspend)}
        onClose={() => setConfirmSuspend(null)}
        onConfirm={() => void handleToggleAccount()}
        title={
          confirmSuspend?.account_status === "SUSPENDED"
            ? "Activate Doctor Account?"
            : "Suspend Doctor Account?"
        }
        description={`Confirm status change for ${confirmSuspend?.full_name ?? ""}.`}
        confirmLabel={
          confirmSuspend?.account_status === "SUSPENDED" ? "Activate" : "Suspend"
        }
        danger={confirmSuspend?.account_status !== "SUSPENDED"}
      />
    </div>
  );
}
