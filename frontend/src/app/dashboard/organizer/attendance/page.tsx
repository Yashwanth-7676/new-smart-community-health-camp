"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ClipboardCheck, RotateCcw } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { ProgressBar } from "@/components/data-display/ProgressIndicators";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchOrganizerCamps,
  fetchOrganizerRegistrations,
  markOrganizerAttendance,
} from "@/services/organizer.service";
import type { OrganizerCampItem, OrganizerRegistrationItem } from "@/types/organizer";

export default function OrganizerAttendancePage() {
  const { pushToast } = useToast();
  const [camps, setCamps] = useState<OrganizerCampItem[]>([]);
  const [campId, setCampId] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<OrganizerRegistrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    fetchOrganizerCamps({ page_size: 50 })
      .then((res) => {
        setCamps(res.items);
        if (res.items.length > 0) setCampId(res.items[0].id);
      })
      .catch(() => {});
  }, []);

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchOrganizerRegistrations({
        camp_id: campId || undefined,
        search,
        page_size: 50,
      });
      setRows(res.items);
    } catch (err) {
      pushToast({
        title: "Failed to load camp attendance",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [campId, search, pushToast]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const activeRows = rows.filter((r) => r.status !== "CANCELLED");
  const attendedCount = activeRows.filter((r) => r.status === "ATTENDED").length;
  const pct =
    activeRows.length > 0 ? Math.round((attendedCount / activeRows.length) * 100) : 0;

  const handleMark = async (
    registrationId: string,
    target: "ATTENDED" | "REGISTERED"
  ) => {
    setBusyId(registrationId);
    try {
      const updated = await markOrganizerAttendance(registrationId, {
        registration_status: target,
        appointment_attendance: target === "ATTENDED" ? "ATTENDED" : "REGISTERED",
      });
      setRows((prev) =>
        prev.map((r) => (r.registration_id === updated.registration_id ? updated : r))
      );
      pushToast({
        title: `Attendance marked: ${target}`,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Attendance update rejected",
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
        <h1 className="text-page-title">Camp Attendance Desk</h1>
        <p className="text-sm text-ink-secondary">
          Track live check-in progress, prevent duplicate updates, and record verified
          staff attribution for every attendance update.
        </p>
      </div>

      <Alert
        variant="info"
        title="Audit-Logged Check-In Attribution"
        description="Each attendance transition records who marked it and when, while blocking inconsistent updates on cancelled passes."
      />

      <GlassCard className="space-y-4 p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <Select
            label="Active Health Camp"
            placeholder="All Managed Camps"
            options={camps.map((c) => ({ value: c.id, label: c.title }))}
            value={campId}
            onChange={(e) => setCampId(e.target.value)}
          />
          <Input
            label="Find Patient or Registration Code"
            placeholder="Scan or type REG code / patient name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <ProgressBar
          label={`Attendance Progress (${attendedCount} of ${activeRows.length} active registrants present)`}
          value={pct}
          tone={pct >= 75 ? "emerald" : "cyan"}
        />
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-5 w-5" />}
          title="No Registrants to Check In"
          description="Select a camp with patient registrations to run live attendance."
        />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <GlassCard key={row.registration_id} className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink-primary">
                      {row.patient_name}
                    </span>
                    <Badge tone="cyan" label={row.registration_code} />
                    <Badge
                      tone={
                        row.status === "ATTENDED"
                          ? "emerald"
                          : row.status === "CANCELLED"
                            ? "crimson"
                            : "blue"
                      }
                      label={row.status}
                    />
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {row.camp_title} · Patient {row.patient_code}
                    {row.marked_by_name && row.attendance_marked_at
                      ? ` · Marked by ${row.marked_by_name} at ${new Date(row.attendance_marked_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                      : ""}
                  </p>
                </div>

                {row.status !== "CANCELLED" ? (
                  <div className="flex items-center gap-2">
                    {row.status !== "ATTENDED" ? (
                      <Button
                        size="sm"
                        variant="primary"
                        loading={busyId === row.registration_id}
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                        onClick={() => handleMark(row.registration_id, "ATTENDED")}
                      >
                        Mark Present
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busyId === row.registration_id}
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={() => handleMark(row.registration_id, "REGISTERED")}
                      >
                        Undo Check-In
                      </Button>
                    )}
                  </div>
                ) : null}
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
