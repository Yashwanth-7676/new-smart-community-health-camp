"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ShieldCheck, UserCheck } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchVolunteerAssignments,
  fetchVolunteerAssistedRegistrations,
  submitVolunteerRegistrationAssistance,
} from "@/services/volunteer.service";
import type {
  VolunteerAssignmentItem,
  VolunteerAssistedRegistrationItem,
} from "@/types/volunteer";

export default function VolunteerRegistrationAssistancePage() {
  const { pushToast } = useToast();
  const [camps, setCamps] = useState<VolunteerAssignmentItem[]>([]);
  const [assisted, setAssisted] = useState<VolunteerAssistedRegistrationItem[]>([]);
  const [campId, setCampId] = useState("");
  const [patientIdentifier, setPatientIdentifier] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [assigns, history] = await Promise.all([
        fetchVolunteerAssignments(),
        fetchVolunteerAssistedRegistrations(),
      ]);
      const eligible = assigns.filter(
        (a) =>
          a.assignment_status !== "CANCELLED" &&
          (a.camp_status === "UPCOMING" || a.camp_status === "ONGOING")
      );
      setCamps(eligible);
      setAssisted(history);
      if (!campId && eligible.length > 0) {
        setCampId(eligible[0].camp_id);
      }
    } catch (err) {
      pushToast({
        title: "Failed to load registration desk",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [campId, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!campId || patientIdentifier.trim().length < 3) {
      pushToast({
        title: "Camp and patient identifier required",
        description: "Enter the consenting patient's registered email or patient code.",
        tone: "warning",
      });
      return;
    }
    setSubmitting(true);
    try {
      const created = await submitVolunteerRegistrationAssistance({
        camp_id: campId,
        patient_identifier: patientIdentifier.trim(),
        notes: notes.trim() || undefined,
      });
      setAssisted((prev) => [created, ...prev]);
      setPatientIdentifier("");
      setNotes("");
      pushToast({
        title: `Registration confirmed (${created.registration_code})`,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Registration assistance rejected",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Patient Registration Assistance</h1>
        <p className="text-sm text-ink-secondary">
          Help consenting patients enroll in your assigned health camps without exposing
          private medical history or account credentials.
        </p>
      </div>

      <Alert
        variant="medical"
        title="Privacy-Minimized Intake Desk"
        description="Volunteers can assist camp enrollment only at assigned camps using a consenting patient's code or email. Medical records, diagnoses, and prescriptions remain hidden."
      />

      <GlassCard className="p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <h2 className="font-display text-base font-bold text-ink-primary">
            Assist Walk-In or Check-In Camp Registration
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            <Select
              label="Assigned Health Camp"
              required
              placeholder="Select assigned camp..."
              options={camps.map((c) => ({
                value: c.camp_id,
                label: `${c.camp_title} (${c.registered_count}/${c.max_capacity})`,
              }))}
              value={campId}
              onChange={(e) => setCampId(e.target.value)}
            />
            <Input
              label="Patient Code or Email"
              required
              placeholder="e.g. DEMO-PAT-001 or patient@example.com"
              value={patientIdentifier}
              onChange={(e) => setPatientIdentifier(e.target.value)}
            />
            <Input
              label="Desk Assistance Note (Optional)"
              placeholder="e.g. Wheelchair assistance needed at entry"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end border-t border-white/10 pt-3">
            <Button
              type="submit"
              variant="primary"
              size="md"
              className="min-h-[44px]"
              loading={submitting}
              disabled={camps.length === 0}
              leftIcon={<UserCheck className="h-4 w-4" />}
            >
              Confirm Camp Registration
            </Button>
          </div>
        </form>
      </GlassCard>

      <div className="space-y-3">
        <h2 className="font-display text-base font-bold text-ink-primary">
          Registrations Assisted by You
        </h2>
        {loading ? (
          <div className="flex justify-center py-8">
            <Spinner />
          </div>
        ) : assisted.length === 0 ? (
          <EmptyState
            icon={<UserCheck className="h-5 w-5" />}
            title="No Assisted Registrations Yet"
            description="Registrations you complete on behalf of consenting patients will appear here."
          />
        ) : (
          assisted.map((r) => (
            <GlassCard key={r.registration_id} className="p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-neon-cyan">
                      {r.registration_code}
                    </span>
                    <span className="font-semibold text-ink-primary">
                      {r.patient_name}
                    </span>
                    <Badge tone="neutral" label={r.patient_code} />
                    <Badge tone="emerald" label={r.status} />
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                    <ShieldCheck className="h-3.5 w-3.5 text-clinical-emerald" />
                    {r.camp_title} · {new Date(r.registered_at).toLocaleString()}
                  </p>
                </div>
              </div>
            </GlassCard>
          ))
        )}
      </div>
    </div>
  );
}
