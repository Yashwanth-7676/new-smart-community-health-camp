"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2 } from "lucide-react";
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
  decideOrganizerApproval,
  fetchAdminOrganizers,
  updateAdminUserStatus,
} from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type { AdminOrganizerItem, ApprovalStatus } from "@/types/auth";

export default function AdminOrganizersPage() {
  const { pushToast } = useToast();
  const [organizers, setOrganizers] = useState<AdminOrganizerItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [approvalFilter, setApprovalFilter] = useState<ApprovalStatus | "">("");
  const [loading, setLoading] = useState(true);

  const [reviewOrg, setReviewOrg] = useState<AdminOrganizerItem | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [confirmSuspend, setConfirmSuspend] = useState<AdminOrganizerItem | null>(null);

  const loadOrganizers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminOrganizers({
        search,
        approval_status: approvalFilter,
        page,
        page_size: 10,
      });
      setOrganizers(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load organizers",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, approvalFilter, page, pushToast]);

  useEffect(() => {
    void loadOrganizers();
  }, [loadOrganizers]);

  const handleDecision = async (decision: "APPROVED" | "REJECTED") => {
    if (!reviewOrg) return;
    try {
      await decideOrganizerApproval(reviewOrg.user_id, decision, reviewNotes);
      pushToast({
        title: `Organizer ${decision.toLowerCase()}`,
        tone: decision === "APPROVED" ? "success" : "warning",
      });
      setReviewOrg(null);
      setReviewNotes("");
      await loadOrganizers();
    } catch (err) {
      pushToast({
        title: "Decision failed",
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
      pushToast({ title: `Organizer status set to ${next}`, tone: "info" });
      await loadOrganizers();
    } catch (err) {
      pushToast({
        title: "Status update failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const columns: TableColumn<AdminOrganizerItem>[] = [
    {
      key: "org",
      header: "Organization",
      render: (o) => (
        <div>
          <p className="font-semibold text-ink-primary">{o.organization_name}</p>
          <p className="text-xs text-ink-secondary">
            {o.full_name} · {o.organization_type ?? "Community Org"}
          </p>
        </div>
      ),
    },
    {
      key: "email",
      header: "Contact Email",
      render: (o) => <span className="font-mono text-xs text-ink-muted">{o.email}</span>,
    },
    {
      key: "camps",
      header: "Camps",
      render: (o) => <span className="font-mono">{o.camp_count}</span>,
    },
    {
      key: "approval",
      header: "Approval",
      render: (o) => (
        <Badge
          label={o.approval_status}
          tone={
            o.approval_status === "APPROVED"
              ? "emerald"
              : o.approval_status === "REJECTED"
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
      render: (o) => (
        <div className="flex justify-end gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setReviewOrg(o);
              setReviewNotes("");
            }}
          >
            Review
          </Button>
          <Button
            size="sm"
            variant={o.account_status === "SUSPENDED" ? "secondary" : "danger"}
            onClick={() => setConfirmSuspend(o)}
          >
            {o.account_status === "SUSPENDED" ? "Activate" : "Suspend"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Organizer Management</h1>
        <p className="text-sm text-ink-secondary">
          Review partner organization credentials and authorize camp organizers.
        </p>
      </div>

      <GlassCard className="grid gap-4 p-5 sm:grid-cols-2">
        <Input
          label="Search organizers"
          placeholder="Organization name, applicant, email..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Approval status"
          value={approvalFilter}
          onChange={(e) => {
            setApprovalFilter(e.target.value as ApprovalStatus | "");
            setPage(1);
          }}
          placeholder="All approval states"
          options={[
            { value: "PENDING", label: "Pending Approval" },
            { value: "APPROVED", label: "Approved" },
            { value: "REJECTED", label: "Rejected" },
          ]}
        />
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : organizers.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title="No Organizers Found"
          description="Organizer applications will appear here for review."
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={organizers}
            rowKey={(o) => o.user_id}
            caption="Organizers table"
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
        open={Boolean(reviewOrg)}
        onClose={() => setReviewOrg(null)}
        title={`Organizer Review: ${reviewOrg?.organization_name ?? ""}`}
        description={`Applicant: ${reviewOrg?.full_name ?? ""} (${reviewOrg?.email ?? ""})`}
        footer={
          <>
            <Button variant="danger" onClick={() => void handleDecision("REJECTED")}>
              Reject
            </Button>
            <Button variant="primary" onClick={() => void handleDecision("APPROVED")}>
              Approve Organizer
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-obsidian/70 p-3.5 text-xs text-ink-secondary">
            <p>
              Organization Type:{" "}
              <strong className="text-ink-primary">
                {reviewOrg?.organization_type ?? "Not specified"}
              </strong>
            </p>
            <p className="mt-1">
              Charter / Reg Ref:{" "}
              <span className="font-mono text-neon-cyan">
                {reviewOrg?.registration_reference ?? "None provided"}
              </span>
            </p>
          </div>
          <Textarea
            label="Review Notes / Rejection Reason"
            placeholder="Optional approval note or rejection reason..."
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
            ? "Activate Organizer?"
            : "Suspend Organizer?"
        }
        description={`Confirm status change for ${confirmSuspend?.organization_name ?? ""}.`}
        confirmLabel={
          confirmSuspend?.account_status === "SUSPENDED" ? "Activate" : "Suspend"
        }
        danger={confirmSuspend?.account_status !== "SUSPENDED"}
      />
    </div>
  );
}
