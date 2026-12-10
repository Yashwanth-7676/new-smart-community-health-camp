"use client";

import type { ReactNode } from "react";
import {
  Activity,
  CalendarClock,
  FileHeart,
  FileText,
  History,
  Pill,
  Stethoscope,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import type { PatientMedicalTimelineResponse, TimelineEventType } from "@/types/clinical";

interface MedicalTimelinePanelProps {
  timeline: PatientMedicalTimelineResponse | null;
  loading?: boolean;
  category: string;
  dateFrom: string;
  dateTo: string;
  onCategoryChange: (value: string) => void;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  onViewVersions?: (recordId: string) => void;
  extraHeader?: ReactNode;
}

const EVENT_TYPE_OPTIONS = [
  { value: "", label: "All Clinical Categories" },
  { value: "CONSULTATION", label: "Consultations" },
  { value: "VITAL_SIGNS", label: "Vital Signs" },
  { value: "MEDICAL_RECORD", label: "Medical Records" },
  { value: "PRESCRIPTION", label: "Prescriptions" },
  { value: "DOCUMENT", label: "Encrypted Documents" },
  { value: "FOLLOW_UP", label: "Follow-Up Plans" },
];

const EVENT_ICON: Record<TimelineEventType, ReactNode> = {
  CONSULTATION: <Stethoscope className="h-4 w-4 text-brand-turquoise" />,
  VITAL_SIGNS: <Activity className="h-4 w-4 text-emerald-700" />,
  MEDICAL_RECORD: <FileHeart className="h-4 w-4 text-clinical-teal" />,
  PRESCRIPTION: <Pill className="h-4 w-4 text-amber-700" />,
  DOCUMENT: <FileText className="h-4 w-4 text-forest-teal" />,
  FOLLOW_UP: <CalendarClock className="h-4 w-4 text-emerald-700" />,
};

export function MedicalTimelinePanel({
  timeline,
  loading = false,
  category,
  dateFrom,
  dateTo,
  onCategoryChange,
  onDateFromChange,
  onDateToChange,
  onViewVersions,
  extraHeader,
}: MedicalTimelinePanelProps) {
  return (
    <div className="space-y-4">
      {extraHeader}

      {timeline && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <GlassCard className="p-3.5">
            <p className="text-xs text-ink-muted">Consultations</p>
            <p className="mt-1 font-display text-xl font-bold text-ink-primary">
              {timeline.consultations_count}
            </p>
          </GlassCard>
          <GlassCard className="p-3.5">
            <p className="text-xs text-ink-muted">Vitals Logged</p>
            <p className="mt-1 font-display text-xl font-bold text-emerald-700">
              {timeline.vitals_count}
            </p>
          </GlassCard>
          <GlassCard className="p-3.5">
            <p className="text-xs text-ink-muted">Medical Records</p>
            <p className="mt-1 font-display text-xl font-bold text-brand-turquoise">
              {timeline.records_count}
            </p>
          </GlassCard>
          <GlassCard className="p-3.5">
            <p className="text-xs text-ink-muted">Prescriptions</p>
            <p className="mt-1 font-display text-xl font-bold text-amber-700">
              {timeline.prescriptions_count}
            </p>
          </GlassCard>
          <GlassCard className="p-3.5">
            <p className="text-xs text-ink-muted">Documents</p>
            <p className="mt-1 font-display text-xl font-bold text-clinical-teal">
              {timeline.documents_count}
            </p>
          </GlassCard>
          <GlassCard className="p-3.5">
            <p className="text-xs text-ink-muted">Follow-Ups</p>
            <p className="mt-1 font-display text-xl font-bold text-ink-primary">
              {timeline.follow_ups_count}
            </p>
          </GlassCard>
        </div>
      )}

      <GlassCard className="grid gap-3 p-4 sm:grid-cols-3">
        <Select
          label="Timeline Category"
          value={category}
          onChange={(e) => onCategoryChange(e.target.value)}
          options={EVENT_TYPE_OPTIONS}
        />
        <Input
          label="From Date"
          type="date"
          value={dateFrom}
          onChange={(e) => onDateFromChange(e.target.value)}
        />
        <Input
          label="To Date"
          type="date"
          value={dateTo}
          onChange={(e) => onDateToChange(e.target.value)}
        />
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-10">
          <Spinner size="lg" />
        </div>
      ) : !timeline || timeline.events.length === 0 ? (
        <EmptyState
          icon={<History className="h-5 w-5" />}
          title="No Longitudinal Clinical Events Found"
          description="No recorded medical events match the active date range or category filter."
        />
      ) : (
        <div className="space-y-3">
          {timeline.events.map((ev) => (
            <GlassCard key={ev.id} className="space-y-2 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-xl border border-clinical-border bg-mint-surface p-2">
                    {EVENT_ICON[ev.event_type]}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge label={ev.event_type.replace("_", " ")} tone="cyan" />
                      {ev.reference_code && (
                        <span className="font-mono text-xs text-ink-muted">
                          {ev.reference_code}
                        </span>
                      )}
                      {ev.status && <Badge label={ev.status} tone="neutral" />}
                    </div>
                    <h4 className="mt-1.5 font-display text-sm font-semibold text-ink-primary">
                      {ev.title}
                    </h4>
                    <p className="text-xs text-ink-secondary">
                      {ev.subtitle ? `${ev.subtitle} · ` : ""}
                      {ev.doctor_name ? `${ev.doctor_name} · ` : ""}
                      {ev.camp_title ?? "Community Camp"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-ink-muted">
                    {new Date(ev.occurred_at).toLocaleString()}
                  </span>
                  {ev.event_type === "MEDICAL_RECORD" &&
                    ev.record_id &&
                    onViewVersions && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => onViewVersions(ev.record_id!)}
                      >
                        Version History
                      </Button>
                    )}
                </div>
              </div>

              {ev.summary && (
                <p className="rounded-lg border border-clinical-border bg-soft-bg p-2.5 text-xs text-ink-secondary">
                  {ev.summary}
                </p>
              )}
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
