"use client";

import { useCallback, useEffect, useState } from "react";
import { HeartHandshake } from "lucide-react";
import { PaginationControls } from "@/components/admin/PaginationControls";
import { Badge } from "@/components/data-display/Badge";
import { DataTable, type TableColumn } from "@/components/data-display/DataTable";
import { ConfirmDialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { fetchAdminVolunteers, updateAdminUserStatus } from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type { AccountStatus, AdminVolunteerItem } from "@/types/auth";

export default function AdminVolunteersPage() {
  const { pushToast } = useToast();
  const [volunteers, setVolunteers] = useState<AdminVolunteerItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AccountStatus | "">("");
  const [loading, setLoading] = useState(true);
  const [confirmTarget, setConfirmTarget] = useState<AdminVolunteerItem | null>(null);

  const loadVolunteers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminVolunteers({
        search,
        status_filter: statusFilter,
        page,
        page_size: 10,
      });
      setVolunteers(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load volunteers",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, page, pushToast]);

  useEffect(() => {
    void loadVolunteers();
  }, [loadVolunteers]);

  const handleToggle = async () => {
    if (!confirmTarget) return;
    const next = confirmTarget.account_status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
    try {
      await updateAdminUserStatus(confirmTarget.user_id, next);
      pushToast({ title: `Volunteer updated to ${next}`, tone: "info" });
      await loadVolunteers();
    } catch (err) {
      pushToast({
        title: "Update failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const columns: TableColumn<AdminVolunteerItem>[] = [
    {
      key: "name",
      header: "Volunteer",
      render: (v) => (
        <div>
          <p className="font-semibold text-ink-primary">{v.full_name}</p>
          <p className="font-mono text-[11px] text-ink-muted">{v.email}</p>
        </div>
      ),
    },
    {
      key: "avail",
      header: "Availability",
      render: (v) => <span className="text-xs text-ink-secondary">{v.availability}</span>,
    },
    {
      key: "exp",
      header: "Experience",
      render: (v) => (
        <span className="line-clamp-1 max-w-xs text-xs text-ink-muted">
          {v.experience_summary}
        </span>
      ),
    },
    {
      key: "camps",
      header: "Assigned Camps",
      render: (v) => <span className="font-mono">{v.assigned_camp_count}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (v) => (
        <Badge
          label={v.account_status}
          tone={
            v.account_status === "ACTIVE"
              ? "emerald"
              : v.account_status === "SUSPENDED"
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
      render: (v) => (
        <Button
          size="sm"
          variant={v.account_status === "SUSPENDED" ? "outline" : "danger"}
          onClick={() => setConfirmTarget(v)}
        >
          {v.account_status === "SUSPENDED" ? "Activate" : "Suspend"}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Volunteer Coordination</h1>
        <p className="text-sm text-ink-secondary">
          Review volunteer availability, camp assignments, and account status.
        </p>
      </div>

      <GlassCard className="grid gap-4 p-5 sm:grid-cols-2">
        <Input
          label="Search volunteers"
          placeholder="Name, email, availability..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Account status"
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
      ) : volunteers.length === 0 ? (
        <EmptyState
          icon={<HeartHandshake className="h-5 w-5" />}
          title="No Volunteers Found"
          description="Registered volunteers will appear here."
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={volunteers}
            rowKey={(v) => v.user_id}
            caption="Volunteers table"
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
        onConfirm={() => void handleToggle()}
        title={
          confirmTarget?.account_status === "SUSPENDED"
            ? "Activate Volunteer?"
            : "Suspend Volunteer?"
        }
        description={`Confirm status change for ${confirmTarget?.full_name ?? ""}.`}
        confirmLabel={
          confirmTarget?.account_status === "SUSPENDED" ? "Activate" : "Suspend"
        }
        danger={confirmTarget?.account_status !== "SUSPENDED"}
      />
    </div>
  );
}
