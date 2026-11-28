"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { PaginationControls } from "@/components/admin/PaginationControls";
import { Badge } from "@/components/data-display/Badge";
import { DataTable, type TableColumn } from "@/components/data-display/DataTable";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { fetchAuditLogs } from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type { AuditLogItem } from "@/types/auth";

export default function AdminActivityLogsPage() {
  const { pushToast } = useToast();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [outcome, setOutcome] = useState("");
  const [loading, setLoading] = useState(true);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAuditLogs({
        search,
        outcome,
        page,
        page_size: 15,
      });
      setLogs(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load audit logs",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, outcome, page, pushToast]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const columns: TableColumn<AuditLogItem>[] = [
    {
      key: "time",
      header: "Timestamp",
      render: (l) => (
        <span className="font-mono text-xs text-ink-muted">
          {new Date(l.created_at).toLocaleString()}
        </span>
      ),
    },
    {
      key: "action",
      header: "Event",
      render: (l) => (
        <span className="font-mono text-xs font-semibold text-neon-cyan">{l.action}</span>
      ),
    },
    {
      key: "role",
      header: "Actor Role",
      render: (l) => l.actor_role ?? "SYSTEM",
    },
    {
      key: "outcome",
      header: "Outcome",
      render: (l) => (
        <Badge
          label={l.outcome}
          tone={l.outcome === "SUCCESS" ? "emerald" : "crimson"}
          dot
        />
      ),
    },
    {
      key: "detail",
      header: "Detail",
      render: (l) => (
        <span className="text-xs text-ink-secondary">{l.detail ?? l.resource_type}</span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Activity &amp; Security Audit Logs</h1>
        <p className="text-sm text-ink-secondary">
          Immutable log of authentication events, credential approvals, camp
          modifications, and access-control blocks.
        </p>
      </div>

      <GlassCard className="grid gap-4 p-5 sm:grid-cols-2">
        <Input
          label="Search event or detail"
          placeholder="e.g., CAMP_CREATED, LOGIN, IDOR..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label="Filter by outcome"
          value={outcome}
          onChange={(e) => {
            setOutcome(e.target.value);
            setPage(1);
          }}
          placeholder="All outcomes"
          options={[
            { value: "SUCCESS", label: "Success" },
            { value: "DENIED", label: "Denied" },
            { value: "FAILURE", label: "Failure" },
          ]}
        />
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : logs.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title="No Matching Audit Events"
          description="Try adjusting your search or outcome filter."
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={logs}
            rowKey={(l) => l.id}
            caption="Admin audit logs"
          />
          <PaginationControls
            page={page}
            totalPages={totalPages}
            totalItems={total}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
