"use client";

import { History } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import type { MedicalRecordVersionItem } from "@/types/clinical";

interface RecordVersionsDialogProps {
  open: boolean;
  onClose: () => void;
  recordTitle: string;
  versions: MedicalRecordVersionItem[];
  loading: boolean;
}

export function RecordVersionsDialog({
  open,
  onClose,
  recordTitle,
  versions,
  loading,
}: RecordVersionsDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Immutable Audit History: ${recordTitle}`}
      description="Prior finalized record snapshots are never overwritten; amendments append a new attributable clinical version."
    >
      {loading ? (
        <div className="flex justify-center py-8">
          <Spinner size="md" />
        </div>
      ) : (
        <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
          {versions.map((v) => (
            <div
              key={v.id}
              className="space-y-1.5 rounded-xl border border-white/10 bg-navy-900/60 p-3.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="h-3.5 w-3.5 text-cyan-300" />
                  <Badge label={`Version v${v.version_number}`} tone="cyan" />
                  <span className="font-semibold text-ink-primary">{v.title}</span>
                </div>
                <span className="font-mono text-ink-muted">
                  {new Date(v.recorded_at).toLocaleString()}
                </span>
              </div>
              {v.amendment_reason && (
                <p className="text-amber-300">
                  Reason: {v.amendment_reason} · Author:{" "}
                  {v.edited_by_name ?? "Attending Physician"}
                </p>
              )}
              <p className="text-ink-secondary">{v.summary}</p>
              {v.diagnosis && (
                <p className="text-emerald-300">Diagnosis: {v.diagnosis}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}
