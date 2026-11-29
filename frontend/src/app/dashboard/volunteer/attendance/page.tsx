"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, LogIn, LogOut, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { ConfirmDialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  checkInVolunteerAssignment,
  checkOutVolunteerAssignment,
  fetchVolunteerAttendance,
} from "@/services/volunteer.service";
import type { VolunteerAssignmentItem } from "@/types/volunteer";

export default function VolunteerAttendancePage() {
  const { pushToast } = useToast();
  const [rows, setRows] = useState<VolunteerAssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: "CHECK_IN" | "CHECK_OUT";
    item: VolunteerAssignmentItem;
  } | null>(null);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchVolunteerAttendance();
      setRows(list);
    } catch (err) {
      pushToast({
        title: "Failed to load attendance history",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const handleConfirm = async () => {
    if (!confirmAction) return;
    const { type, item } = confirmAction;
    setBusyId(item.assignment_id);
    try {
      const updated =
        type === "CHECK_IN"
          ? await checkInVolunteerAssignment(item.assignment_id)
          : await checkOutVolunteerAssignment(item.assignment_id);
      setRows((prev) =>
        prev.map((r) => (r.assignment_id === updated.assignment_id ? updated : r))
      );
      pushToast({
        title:
          type === "CHECK_IN" ? "Shift check-in recorded" : "Shift check-out recorded",
        tone: "success",
      });
      setConfirmAction(null);
    } catch (err) {
      pushToast({
        title: "Attendance action rejected",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Shift Check-In &amp; Attendance</h1>
        <p className="text-sm text-ink-secondary">
          Record verified server-timestamped check-in and check-out times for your
          assigned health camp shifts.
        </p>
      </div>

      <Alert
        variant="info"
        title="Server-Verified Attendance Timestamps"
        description="Check-in and check-out timestamps are recorded server-side and audit-logged. Duplicate check-ins and cancelled shift check-ins are blocked."
      />

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
          title="No Shift Assignments"
          description="Your volunteer shift check-in records will appear once assigned to a camp."
        />
      ) : (
        <div className="space-y-4">
          {rows.map((a) => {
            const canCheckIn =
              a.assignment_status === "ASSIGNED" && a.camp_status !== "CANCELLED";
            const canCheckOut = a.assignment_status === "CHECKED_IN";
            return (
              <GlassCard key={a.assignment_id} className="p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-base font-bold text-ink-primary">
                        {a.camp_title}
                      </h2>
                      <Badge tone="coral" label={a.station_role} />
                      <Badge
                        tone={
                          a.assignment_status === "CHECKED_IN"
                            ? "mint"
                            : a.assignment_status === "CANCELLED"
                              ? "coral"
                              : "cyan"
                        }
                        label={a.assignment_status}
                      />
                    </div>
                    <p className="text-xs text-ink-secondary">
                      {a.location_name}, {a.city} · Camp Date{" "}
                      {new Date(a.camp_start).toLocaleDateString()}
                    </p>
                    <p className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="h-3.5 w-3.5 text-clinical-emerald" />
                        Check-In:{" "}
                        {a.checked_in_at
                          ? new Date(a.checked_in_at).toLocaleString()
                          : "Not recorded"}
                      </span>
                      <span>
                        Check-Out:{" "}
                        {a.checked_out_at
                          ? new Date(a.checked_out_at).toLocaleString()
                          : "Not recorded"}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {canCheckIn ? (
                      <Button
                        size="md"
                        variant="primary"
                        className="min-h-[44px]"
                        loading={busyId === a.assignment_id}
                        leftIcon={<LogIn className="h-4 w-4" />}
                        onClick={() => setConfirmAction({ type: "CHECK_IN", item: a })}
                      >
                        Check In
                      </Button>
                    ) : null}
                    {canCheckOut ? (
                      <Button
                        size="md"
                        variant="secondary"
                        className="min-h-[44px]"
                        loading={busyId === a.assignment_id}
                        leftIcon={<LogOut className="h-4 w-4" />}
                        onClick={() => setConfirmAction({ type: "CHECK_OUT", item: a })}
                      >
                        Check Out
                      </Button>
                    ) : null}
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={handleConfirm}
        title={
          confirmAction?.type === "CHECK_IN"
            ? "Confirm Shift Check-In?"
            : "Confirm Shift Check-Out?"
        }
        description={
          confirmAction
            ? `${confirmAction.item.camp_title} (${confirmAction.item.station_role}). Timestamp will be recorded server-side.`
            : ""
        }
        confirmLabel={
          confirmAction?.type === "CHECK_IN" ? "Record Check-In" : "Record Check-Out"
        }
      />
    </div>
  );
}
