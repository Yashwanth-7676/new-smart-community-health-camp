"use client";

import { useCallback, useEffect, useState } from "react";
import { Compass, MapPin, Phone, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchVolunteerAssignments } from "@/services/volunteer.service";
import type { VolunteerAssignmentItem } from "@/types/volunteer";

export default function VolunteerCampInfoPage() {
  const { pushToast } = useToast();
  const [camps, setCamps] = useState<VolunteerAssignmentItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadInfo = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchVolunteerAssignments();
      setCamps(list);
    } catch (err) {
      pushToast({
        title: "Failed to load field camp information",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Camp Location &amp; Field Brief</h1>
        <p className="text-sm text-ink-secondary">
          Venue access details, reporting instructions, accessibility notes, and organizer
          field contacts for your assigned camps.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : camps.length === 0 ? (
        <EmptyState
          icon={<MapPin className="h-5 w-5" />}
          title="No Assigned Camp Briefs"
          description="Location briefs and organizer instructions appear once you are rostered to a camp."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {camps.map((c) => (
            <GlassCard key={c.assignment_id} className="space-y-3 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-ink-primary">
                  {c.camp_title}
                </h2>
                <Badge tone="cyan" label={c.station_role} />
              </div>

              <div className="space-y-1.5 text-xs text-ink-secondary">
                <p className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-neon-cyan" />
                  {c.location_name} — {c.address_line}, {c.city}
                  {c.state ? `, ${c.state}` : ""}
                  {c.postal_code ? ` ${c.postal_code}` : ""}
                </p>
                <p>
                  <strong className="text-ink-primary">Reporting Window:</strong>{" "}
                  {new Date(c.reporting_time).toLocaleString()}
                </p>
                <p className="flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-electric-blue" />
                  <strong className="text-ink-primary">Organizer:</strong>{" "}
                  {c.organizer_name ?? "Operations"}
                  {c.organizer_contact ? ` · ${c.organizer_contact}` : ""}
                </p>
                {c.accessibility_info ? (
                  <p className="flex items-center gap-1.5 text-clinical-emerald">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {c.accessibility_info}
                  </p>
                ) : null}
                {c.latitude !== null && c.longitude !== null ? (
                  <p className="flex items-center gap-1.5 font-mono text-[11px] text-ink-muted">
                    <Compass className="h-3.5 w-3.5" />
                    GPS: {c.latitude.toFixed(4)}, {c.longitude.toFixed(4)}
                  </p>
                ) : null}
              </div>

              {c.reporting_instructions ? (
                <div className="rounded-xl border border-neon-cyan/25 bg-neon-cyan/5 p-3 text-xs text-ink-primary">
                  <strong>Field Instructions: </strong>
                  {c.reporting_instructions}
                </div>
              ) : null}
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
