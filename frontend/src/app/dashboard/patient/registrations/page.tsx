"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, ClipboardList, MapPin, QrCode } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { ConfirmDialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  cancelPatientRegistration,
  fetchPatientRegistrations,
} from "@/services/patient.service";
import type { PatientRegistrationItem } from "@/types/patient";

export default function PatientRegistrationsPage() {
  const { pushToast } = useToast();
  const [registrations, setRegistrations] = useState<PatientRegistrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelTarget, setCancelTarget] = useState<PatientRegistrationItem | null>(null);

  const loadRegistrations = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchPatientRegistrations();
      setRegistrations(items);
    } catch (err) {
      pushToast({
        title: "Failed to load registrations",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadRegistrations();
  }, [loadRegistrations]);

  const handleCancel = async () => {
    if (!cancelTarget) return;
    try {
      await cancelPatientRegistration(cancelTarget.id);
      pushToast({ title: "Camp registration cancelled", tone: "info" });
      await loadRegistrations();
    } catch (err) {
      pushToast({
        title: "Cancellation failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-page-title">My Camp Registrations</h1>
          <p className="text-sm text-ink-secondary">
            Track your active and past community health camp passes.
          </p>
        </div>
        <Link
          href="/dashboard/patient/camps"
          className="inline-flex h-10 items-center rounded-xl border border-neon-cyan/40 bg-electric-blue px-4 text-xs font-semibold text-white"
        >
          Find Another Camp
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : registrations.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="No Camp Registrations Yet"
          description="Discover nearby community health camps and reserve your pass."
          action={
            <Link
              href="/dashboard/patient/camps"
              className="inline-flex h-9 items-center rounded-lg border border-neon-cyan/40 bg-electric-blue px-4 text-xs font-semibold text-white"
            >
              Browse Health Camps
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {registrations.map((reg) => (
            <GlassCard key={reg.id} className="flex flex-col justify-between p-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge
                    label={reg.status}
                    tone={
                      reg.status === "REGISTERED"
                        ? "emerald"
                        : reg.status === "CANCELLED"
                          ? "crimson"
                          : "blue"
                    }
                    dot
                  />
                  <span className="font-mono text-xs text-neon-cyan">
                    {reg.registration_code}
                  </span>
                </div>

                <h2 className="font-display text-lg font-semibold text-ink-primary">
                  {reg.camp_title}
                </h2>
                <div className="space-y-1 text-xs text-ink-secondary">
                  <p className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-neon-cyan" />
                    <span>
                      {reg.location_name} · {reg.city}
                    </span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Calendar className="h-3.5 w-3.5 text-electric-blue" />
                    <span>{new Date(reg.camp_start).toLocaleString()}</span>
                  </p>
                  {reg.queue_number ? (
                    <p className="font-mono text-neon-cyan">
                      Queue: {reg.queue_number} ({reg.queue_status})
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
                {reg.status !== "CANCELLED" ? (
                  <Link
                    href={`/dashboard/patient/passes?registrationId=${reg.id}`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neon-cyan/40 bg-electric-blue px-3.5 text-xs font-semibold text-white"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    Digital QR Pass
                  </Link>
                ) : null}
                <Link
                  href={`/dashboard/patient/camps/${reg.camp_id}`}
                  className="glass-control inline-flex h-9 items-center rounded-lg px-3.5 text-xs font-semibold text-ink-primary"
                >
                  View Camp
                </Link>
                {reg.can_cancel ? (
                  <Button size="sm" variant="danger" onClick={() => setCancelTarget(reg)}>
                    Cancel Registration
                  </Button>
                ) : null}
              </div>
            </GlassCard>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => void handleCancel()}
        title="Cancel Camp Registration?"
        description={`Cancelling registration ${cancelTarget?.registration_code ?? ""} also cancels any upcoming appointments at this camp.`}
        confirmLabel="Confirm Cancel"
        danger
      />
    </div>
  );
}
