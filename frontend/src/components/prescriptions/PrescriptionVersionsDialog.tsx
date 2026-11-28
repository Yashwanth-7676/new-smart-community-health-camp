"use client";

import { History } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import type { PrescriptionVersionItem } from "@/types/prescription";

interface PrescriptionVersionsDialogProps {
  open: boolean;
  onClose: () => void;
  prescriptionCode: string;
  versions: PrescriptionVersionItem[];
  loading: boolean;
}

export function PrescriptionVersionsDialog({
  open,
  onClose,
  prescriptionCode,
  versions,
  loading,
}: PrescriptionVersionsDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Audit History: ${prescriptionCode}`}
      description="Prescriptions are versioned immutably on issuance, amendment, and cancellation."
      className="max-w-2xl"
    >
      {loading ? (
        <div className="flex justify-center py-8">
          <Spinner size="md" />
        </div>
      ) : versions.length === 0 ? (
        <p className="py-4 text-sm text-ink-secondary">
          No historical snapshots recorded yet.
        </p>
      ) : (
        <div className="max-h-[440px] space-y-3 overflow-y-auto pr-1">
          {versions.map((v) => (
            <div
              key={v.id}
              className="space-y-2 rounded-xl border border-white/10 bg-navy-900/60 p-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="h-3.5 w-3.5 text-cyan-300" />
                  <Badge label={`v${v.version_number}`} tone="cyan" />
                  <Badge
                    label={v.status}
                    tone={
                      v.status === "CANCELLED"
                        ? "crimson"
                        : v.status === "AMENDED"
                          ? "amber"
                          : "emerald"
                    }
                  />
                </div>
                <span className="font-mono text-ink-muted">
                  {new Date(v.recorded_at).toLocaleString()}
                </span>
              </div>
              {v.change_reason && (
                <p className="text-amber-300">
                  Reason: {v.change_reason} · Clinician:{" "}
                  {v.edited_by_name ?? "Authorized Physician"}
                </p>
              )}
              <ul className="space-y-1 text-ink-secondary">
                {v.items.map((item, idx) => (
                  <li key={idx}>
                    • <strong className="text-ink-primary">{item.medication_name}</strong>
                    {item.strength ? ` (${item.strength})` : ""} — {item.dosage},{" "}
                    {item.frequency}, {item.duration_days}d · {item.route || "Oral"}
                  </li>
                ))}
              </ul>
              {v.general_instructions && (
                <p className="text-ink-muted">Instructions: {v.general_instructions}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
