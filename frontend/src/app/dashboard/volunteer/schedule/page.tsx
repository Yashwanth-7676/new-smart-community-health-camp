"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, MapPin } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchVolunteerSchedule } from "@/services/volunteer.service";
import type { VolunteerAssignmentItem } from "@/types/volunteer";

export default function VolunteerSchedulePage() {
  const { pushToast } = useToast();
  const [dateFrom, setDateFrom] = useState("");
  const [items, setItems] = useState<VolunteerAssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadSchedule = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchVolunteerSchedule(dateFrom || undefined);
      setItems(list);
    } catch (err) {
      pushToast({
        title: "Failed to load camp schedule",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [dateFrom, pushToast]);

  useEffect(() => {
    void loadSchedule();
  }, [loadSchedule]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Volunteer Camp Schedule</h1>
        <p className="text-sm text-ink-secondary">
          Chronological shift calendar for your assigned health camps and check-in
          reporting windows.
        </p>
      </div>

      <GlassCard className="p-4">
        <div className="max-w-xs">
          <Input
            label="Show Schedule From"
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
          icon={<CalendarClock className="h-5 w-5" />}
          title="No Scheduled Shifts"
          description="Your upcoming and completed camp assignments will appear along this timeline."
        />
      ) : (
        <div className="relative space-y-4 pl-6 before:absolute before:bottom-2 before:left-2.5 before:top-2 before:w-px before:bg-white/10">
          {items.map((a) => (
            <div key={a.assignment_id} className="relative">
              <span className="absolute -left-6 top-5 flex h-5 w-5 items-center justify-center rounded-full border border-neon-cyan/40 bg-obsidian">
                <CalendarClock className="h-3 w-3 text-neon-cyan" />
              </span>
              <GlassCard className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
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
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-secondary">
                    <MapPin className="h-3.5 w-3.5 text-rose-300" />
                    {a.location_name}, {a.city}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    Reporting: {new Date(a.reporting_time).toLocaleString()} · Camp ends{" "}
                    {new Date(a.camp_end).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>

                <Link href="/dashboard/volunteer/attendance">
                  <Button size="md" variant="outline" className="min-h-[44px]">
                    Open Attendance
                  </Button>
                </Link>
              </GlassCard>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
