"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, Compass, Eye, MapPin } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchVolunteerAssignments } from "@/services/volunteer.service";
import type {
  VolunteerAssignmentItem,
  VolunteerAssignmentStatus,
} from "@/types/volunteer";

const STATUS_OPTIONS = [
  { value: "", label: "All Assignment Statuses" },
  { value: "ASSIGNED", label: "Assigned" },
  { value: "CHECKED_IN", label: "Checked In" },
  { value: "CHECKED_OUT", label: "Checked Out" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

export default function VolunteerAssignmentsPage() {
  const { pushToast } = useToast();
  const [items, setItems] = useState<VolunteerAssignmentItem[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<VolunteerAssignmentStatus | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<VolunteerAssignmentItem | null>(null);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchVolunteerAssignments({
        search,
        status_filter: statusFilter,
        date_from: dateFrom || undefined,
      });
      setItems(data);
    } catch (err) {
      pushToast({
        title: "Failed to load assignments",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, dateFrom, pushToast]);

  useEffect(() => {
    void loadAssignments();
  }, [loadAssignments]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">My Camp Assignments</h1>
        <p className="text-sm text-ink-secondary">
          View your assigned community health camps, station roles, reporting times, and
          organizer contacts.
        </p>
      </div>

      <GlassCard className="p-4">
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label="Search assignments"
            placeholder="Camp name, venue, city, or station role..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            label="Assignment Status"
            options={STATUS_OPTIONS}
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as VolunteerAssignmentStatus | "")
            }
          />
          <Input
            label="From Date"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
        </div>
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Compass className="h-5 w-5" />}
          title="No Camp Assignments Found"
          description="Assignments from camp organizers or administrators will appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((a) => (
            <GlassCard key={a.assignment_id} className="p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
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
                  <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
                    <MapPin className="h-3.5 w-3.5 text-rose-300" />
                    {a.location_name}, {a.address_line}, {a.city}
                  </p>
                  <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                    <Calendar className="h-3.5 w-3.5" />
                    Report: {new Date(a.reporting_time).toLocaleString()} · Camp:{" "}
                    {new Date(a.camp_start).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    –{" "}
                    {new Date(a.camp_end).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>

                <Button
                  size="md"
                  variant="secondary"
                  className="min-h-[44px]"
                  leftIcon={<Eye className="h-4 w-4" />}
                  onClick={() => setDetail(a)}
                >
                  Assignment Brief
                </Button>
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.camp_title ?? "Assignment Details"}
        description={
          detail ? `${detail.station_role} · ${detail.assignment_status}` : undefined
        }
        className="max-w-xl"
      >
        {detail ? (
          <div className="space-y-3 text-xs text-ink-secondary">
            <p className="text-sm text-ink-primary">{detail.camp_description}</p>
            <div className="rounded-xl border border-white/10 bg-deep-navy/70 p-3 space-y-1.5">
              <p>
                <strong className="text-ink-primary">Venue:</strong>{" "}
                {detail.location_name} — {detail.address_line}, {detail.city}
              </p>
              <p>
                <strong className="text-ink-primary">Reporting Time:</strong>{" "}
                {new Date(detail.reporting_time).toLocaleString()}
              </p>
              <p>
                <strong className="text-ink-primary">Organizer:</strong>{" "}
                {detail.organizer_name ?? "Platform Operations"}
                {detail.organizer_contact ? ` (${detail.organizer_contact})` : ""}
              </p>
              {detail.reporting_instructions ? (
                <p>
                  <strong className="text-neon-cyan">Instructions:</strong>{" "}
                  {detail.reporting_instructions}
                </p>
              ) : null}
              {detail.accessibility_info ? (
                <p>
                  <strong className="text-ink-primary">Accessibility:</strong>{" "}
                  {detail.accessibility_info}
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
