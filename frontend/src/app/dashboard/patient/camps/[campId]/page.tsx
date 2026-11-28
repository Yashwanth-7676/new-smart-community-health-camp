"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Calendar, CheckCircle2, MapPin, Stethoscope } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchPatientCampDetail,
  registerForPatientCamp,
} from "@/services/patient.service";
import type { PatientCampItem } from "@/types/patient";

export default function PatientCampDetailPage() {
  const params = useParams<{ campId: string }>();
  const { pushToast } = useToast();

  const [camp, setCamp] = useState<PatientCampItem | null>(null);
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadCamp = useCallback(async () => {
    setLoading(true);
    try {
      const detail = await fetchPatientCampDetail(params.campId);
      setCamp(detail);
    } catch (err) {
      pushToast({
        title: "Unable to load camp details",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [params.campId, pushToast]);

  useEffect(() => {
    void loadCamp();
  }, [loadCamp]);

  const handleRegister = async () => {
    if (!camp) return;
    setSubmitting(true);
    try {
      const reg = await registerForPatientCamp(camp.id, notes);
      pushToast({
        title: "Registered successfully",
        description: `Registration Code: ${reg.registration_code}`,
        tone: "success",
      });
      await loadCamp();
    } catch (err) {
      pushToast({
        title: "Registration failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || !camp) {
    return (
      <div className="flex justify-center py-16">
        <Spinner size="lg" />
      </div>
    );
  }

  const eligible =
    (camp.status === "UPCOMING" || camp.status === "ONGOING") && camp.remaining_spots > 0;

  return (
    <div className="max-w-4xl space-y-6">
      <Link
        href="/dashboard/patient/camps"
        className="inline-flex items-center gap-2 text-xs font-semibold text-ink-secondary hover:text-neon-cyan"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Health Camps
      </Link>

      <GlassCard variant="floating" className="space-y-6 p-7">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge label={camp.status} tone="cyan" dot />
          <Badge
            label={`${camp.remaining_spots} of ${camp.max_capacity} spots remaining`}
            tone={camp.remaining_spots > 0 ? "emerald" : "crimson"}
          />
          {camp.is_registered ? (
            <Badge label="You Are Registered" tone="emerald" dot />
          ) : null}
        </div>

        <div>
          <h1 className="text-page-title">{camp.title}</h1>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
            {camp.description}
          </p>
        </div>

        <div className="grid gap-4 rounded-2xl border border-white/10 bg-obsidian/70 p-4 sm:grid-cols-2">
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-5 w-5 text-neon-cyan" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Venue &amp; Address
              </p>
              <p className="mt-1 text-sm font-medium text-ink-primary">
                {camp.location_name}
              </p>
              <p className="text-xs text-ink-secondary">
                {camp.address_line}, {camp.city}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Calendar className="mt-0.5 h-5 w-5 text-electric-blue" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Schedule
              </p>
              <p className="mt-1 text-sm font-medium text-ink-primary">
                {new Date(camp.start_datetime).toLocaleString()}
              </p>
              <p className="text-xs text-ink-secondary">
                Until {new Date(camp.end_datetime).toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              Available Services
            </p>
            <ul className="mt-2.5 space-y-1.5">
              {camp.specialties.map((s) => (
                <li key={s} className="flex items-center gap-2 text-sm text-ink-primary">
                  <CheckCircle2 className="h-4 w-4 text-clinical-emerald" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              Assigned Verified Physicians
            </p>
            {camp.assigned_doctors.length === 0 ? (
              <p className="mt-2 text-xs text-ink-muted">
                Physician roster pending assignment.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {camp.assigned_doctors.map((d) => (
                  <li
                    key={d.doctor_user_id}
                    className="flex items-center gap-2 rounded-xl border border-white/10 bg-surface/60 px-3 py-2 text-xs"
                  >
                    <Stethoscope className="h-4 w-4 text-neon-cyan" />
                    <span className="font-semibold text-ink-primary">{d.full_name}</span>
                    <span className="text-ink-muted">({d.specialization})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {camp.is_registered ? (
          <Alert
            variant="success"
            title="Registration Active"
            description="You are enrolled in this camp. You can book a doctor slot or manage your registration anytime."
            action={
              <Link
                href={`/dashboard/patient/appointments?book=1&camp=${camp.id}`}
                className="inline-flex h-9 items-center rounded-lg border border-neon-cyan/40 bg-electric-blue px-3.5 text-xs font-semibold text-white"
              >
                Book Appointment Slot
              </Link>
            }
          />
        ) : eligible ? (
          <div className="space-y-3 border-t border-white/10 pt-5">
            <Textarea
              label="Optional Registration Note"
              placeholder="Accessibility needs or visit reason (optional)..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <Button
              variant="primary"
              size="lg"
              loading={submitting}
              onClick={() => void handleRegister()}
            >
              Confirm Camp Registration
            </Button>
          </div>
        ) : (
          <Alert
            variant="warning"
            title="Registration Unavailable"
            description="This camp is closed, cancelled, or at maximum capacity."
          />
        )}
      </GlassCard>
    </div>
  );
}
