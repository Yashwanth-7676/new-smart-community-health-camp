"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { QrCode } from "lucide-react";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { DigitalPassCard } from "@/components/patient/DigitalPassCard";
import { Button } from "@/components/ui/Button";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchPatientRegistrations } from "@/services/patient.service";
import type { PatientRegistrationItem } from "@/types/patient";

function PatientPassesInner() {
  const searchParams = useSearchParams();
  const requestedRegId = searchParams.get("registrationId") ?? "";
  const { pushToast } = useToast();

  const [registrations, setRegistrations] = useState<PatientRegistrationItem[]>([]);
  const [selectedId, setSelectedId] = useState(requestedRegId);
  const [loading, setLoading] = useState(true);

  const loadPasses = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchPatientRegistrations();
      const eligible = items.filter((r) => r.status !== "CANCELLED");
      setRegistrations(eligible);
      setSelectedId((prev) => {
        if (requestedRegId && eligible.some((r) => r.id === requestedRegId)) {
          return requestedRegId;
        }
        if (prev && eligible.some((r) => r.id === prev)) return prev;
        return eligible[0]?.id ?? "";
      });
    } catch (err) {
      pushToast({
        title: "Failed to load registrations",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast, requestedRegId]);

  useEffect(() => {
    void loadPasses();
  }, [loadPasses]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neon-cyan">
            Express Digital Gate Entry
          </p>
          <h1 className="mt-1 text-page-title">My Digital QR Passes</h1>
          <p className="text-sm text-ink-secondary">
            Present your high-contrast QR ticket at the camp entrance to confirm
            attendance and receive your queue token.
          </p>
        </div>
        <Link
          href="/dashboard/patient/registrations"
          className="glass-control inline-flex h-10 items-center rounded-xl px-4 text-xs font-semibold text-ink-primary"
        >
          Manage Registrations
        </Link>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : registrations.length === 0 ? (
        <EmptyState
          icon={<QrCode className="h-6 w-6" />}
          title="No Active Digital Passes"
          description="Register for an upcoming community health camp to generate your encrypted QR entry pass."
          action={
            <Link
              href="/dashboard/patient/camps"
              className="inline-flex h-10 items-center rounded-xl border border-neon-cyan/40 bg-electric-blue px-4 text-xs font-semibold text-white"
            >
              Browse Health Camps
            </Link>
          }
        />
      ) : (
        <div className="space-y-5">
          {registrations.length > 1 ? (
            <div className="flex flex-wrap gap-2">
              {registrations.map((r) => (
                <Button
                  key={r.id}
                  size="sm"
                  variant={selectedId === r.id ? "primary" : "outline"}
                  onClick={() => setSelectedId(r.id)}
                >
                  {r.camp_title} ({r.registration_code})
                </Button>
              ))}
            </div>
          ) : null}

          {selectedId ? <DigitalPassCard registrationId={selectedId} /> : null}
        </div>
      )}
    </div>
  );
}

export default function PatientPassesPage() {
  return (
    <Suspense fallback={<Spinner size="lg" />}>
      <PatientPassesInner />
    </Suspense>
  );
}
