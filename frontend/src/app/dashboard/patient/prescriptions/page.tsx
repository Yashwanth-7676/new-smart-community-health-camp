"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  Eye,
  FileSpreadsheet,
  History,
  Pill,
  Printer,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { PrescriptionPrintDocument } from "@/components/prescriptions/PrescriptionPrintDocument";
import { PrescriptionVersionsDialog } from "@/components/prescriptions/PrescriptionVersionsDialog";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import { downloadProtectedPatientFile } from "@/services/patient.service";
import {
  fetchPatientPrescriptionsFiltered,
  fetchPatientPrescriptionVersions,
  openPrintablePrescriptionHtml,
} from "@/services/prescription.service";
import type { PrescriptionStatus } from "@/types/doctor";
import type { PatientPrescriptionItem } from "@/types/patient";
import type { PrescriptionVersionItem } from "@/types/prescription";

const STATUS_TONE: Record<
  PrescriptionStatus,
  "amber" | "cyan" | "emerald" | "crimson" | "neutral"
> = {
  DRAFT: "amber",
  ISSUED: "emerald",
  AMENDED: "cyan",
  CANCELLED: "crimson",
  EXPIRED: "neutral",
};

export default function PatientPrescriptionsPage() {
  const { pushToast } = useToast();
  const [prescriptions, setPrescriptions] = useState<PatientPrescriptionItem[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PrescriptionStatus | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedRx, setSelectedRx] = useState<PatientPrescriptionItem | null>(null);

  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versionsCode, setVersionsCode] = useState("");
  const [versions, setVersions] = useState<PrescriptionVersionItem[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const loadPrescriptions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPatientPrescriptionsFiltered({
        status_filter: statusFilter,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
      });
      setPrescriptions(data);
    } catch (err) {
      pushToast({
        title: "Failed to load prescriptions",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, dateFrom, dateTo, pushToast]);

  useEffect(() => {
    void loadPrescriptions();
  }, [loadPrescriptions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return prescriptions;
    return prescriptions.filter((rx) => {
      const medsMatch = rx.items.some((m) => m.medication_name.toLowerCase().includes(q));
      return (
        rx.prescription_code.toLowerCase().includes(q) ||
        (rx.doctor_name ?? "").toLowerCase().includes(q) ||
        (rx.camp_title ?? "").toLowerCase().includes(q) ||
        medsMatch
      );
    });
  }, [prescriptions, search]);

  const handleDownload = async (rx: PatientPrescriptionItem) => {
    try {
      await downloadProtectedPatientFile(
        `/patient/prescriptions/${rx.id}/download`,
        `${rx.prescription_code}.txt`
      );
      pushToast({ title: "Prescription summary downloaded", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Download failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleOpenVersions = async (rx: PatientPrescriptionItem) => {
    setVersionsCode(rx.prescription_code);
    setVersionsOpen(true);
    setLoadingVersions(true);
    try {
      const v = await fetchPatientPrescriptionVersions(rx.id);
      setVersions(v);
    } catch (err) {
      pushToast({
        title: "Unable to load version history",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoadingVersions(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Prescriptions &amp; Medication History</h1>
        <p className="text-sm text-ink-secondary">
          Digital medication orders issued by verified camp physicians, including version
          history, amendments, and printable summaries.
        </p>
      </div>

      <Alert
        variant="medical"
        title="Medication Guidance & Clinician Verification"
        description="Medication orders are read-only and authored solely by authorized doctors. Direct any questions about dosage, timing, or substitutions to a healthcare professional before changing how you take medicine."
      />

      <GlassCard className="grid gap-3 p-4 md:grid-cols-4">
        <Input
          label="Search Medications"
          placeholder="RX code, doctor, or drug name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select
          label="Prescription Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as PrescriptionStatus | "")}
          options={[
            { value: "", label: "All Non-Draft Orders" },
            { value: "ISSUED", label: "Active / Issued" },
            { value: "AMENDED", label: "Amended" },
            { value: "CANCELLED", label: "Cancelled" },
            { value: "EXPIRED", label: "Expired" },
          ]}
        />
        <Input
          label="From Date"
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
        />
        <Input
          label="To Date"
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
        />
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet className="h-5 w-5" />}
          title="No Prescriptions Found"
          description="Issued prescriptions from attended consultations will appear here once finalized by your physician."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((rx) => {
            const st = (rx.status ?? "ISSUED") as PrescriptionStatus;
            return (
              <GlassCard key={rx.id} className="space-y-4 p-5">
                <div className="flex flex-col gap-4 border-b border-white/10 pb-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neon-cyan/30 bg-neon-cyan/10 text-neon-cyan">
                        <Pill className="h-4 w-4" />
                      </span>
                      <h2 className="font-display text-base font-bold text-ink-primary">
                        {rx.prescription_code}
                      </h2>
                      <Badge
                        tone={STATUS_TONE[st]}
                        label={`${st} · v${rx.version_number ?? 1}`}
                      />
                      <Badge
                        tone="blue"
                        label={`${rx.items.length} Medication${rx.items.length === 1 ? "" : "s"}`}
                      />
                    </div>
                    <p className="text-xs text-ink-muted">
                      Prescribed by {rx.doctor_name ?? "Attending Physician"}
                      {rx.doctor_specialization ? ` (${rx.doctor_specialization})` : ""}
                      {rx.camp_title ? ` · ${rx.camp_title}` : ""} · Issued{" "}
                      {new Date(rx.issued_at).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<History className="h-4 w-4" />}
                      onClick={() => void handleOpenVersions(rx)}
                    >
                      History
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<Eye className="h-4 w-4" />}
                      onClick={() => setSelectedRx(rx)}
                    >
                      A4 Details
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      leftIcon={<Printer className="h-4 w-4" />}
                      onClick={() =>
                        void openPrintablePrescriptionHtml("patient", rx.id).catch((e) =>
                          pushToast({
                            title: "Print view blocked",
                            description: extractApiErrorMessage(e),
                            tone: "warning",
                          })
                        )
                      }
                    >
                      Print
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      leftIcon={<Download className="h-4 w-4" />}
                      onClick={() => void handleDownload(rx)}
                    >
                      Download
                    </Button>
                  </div>
                </div>

                {rx.cancellation_reason && (
                  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                    <strong>Cancellation Notice:</strong> {rx.cancellation_reason}
                  </div>
                )}
                {rx.amendment_reason && !rx.cancellation_reason && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                    <strong>Amended (v{rx.version_number ?? 2}):</strong>{" "}
                    {rx.amendment_reason}
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-2">
                  {rx.items.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-white/10 bg-deep-navy/70 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-ink-primary">
                          {item.medication_name}
                          {item.strength ? ` (${item.strength})` : ""}
                        </p>
                        <Badge
                          tone="emerald"
                          label={`${item.duration_days} day${item.duration_days === 1 ? "" : "s"}`}
                        />
                      </div>
                      <p className="mt-1 text-xs text-neon-cyan">
                        {item.dosage} · {item.frequency} · {item.route || "Oral"}
                        {item.quantity ? ` · Qty: ${item.quantity}` : ""}
                      </p>
                      {item.instructions && (
                        <p className="mt-2 text-xs text-ink-secondary">
                          {item.instructions}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {rx.general_instructions && (
                  <div className="rounded-xl border border-neon-cyan/20 bg-neon-cyan/5 p-3 text-xs text-ink-secondary">
                    <span className="font-semibold text-neon-cyan">
                      Doctor Instructions:{" "}
                    </span>
                    {rx.general_instructions}
                  </div>
                )}
              </GlassCard>
            );
          })}
        </div>
      )}

      <Dialog
        open={Boolean(selectedRx)}
        onClose={() => setSelectedRx(null)}
        title={`Official Prescription Summary: ${selectedRx?.prescription_code ?? ""}`}
        className="max-w-3xl"
      >
        {selectedRx && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <ShieldCheck className="h-4 w-4 text-clinical-emerald" />
              <span>
                Status: {selectedRx.status ?? "ISSUED"} (v{selectedRx.version_number ?? 1}
                )
              </span>
            </div>
            <PrescriptionPrintDocument
              prescriptionCode={selectedRx.prescription_code}
              status={selectedRx.status ?? "ISSUED"}
              versionNumber={selectedRx.version_number ?? 1}
              issuedAt={selectedRx.issued_at}
              expiresAt={selectedRx.expires_at}
              patientName="Authenticated Patient"
              doctorName={selectedRx.doctor_name}
              doctorMeta={
                [selectedRx.doctor_specialization, selectedRx.doctor_license_masked]
                  .filter(Boolean)
                  .join(" · ") || null
              }
              campTitle={selectedRx.camp_title}
              generalInstructions={selectedRx.general_instructions}
              amendmentReason={selectedRx.amendment_reason}
              cancellationReason={selectedRx.cancellation_reason}
              items={selectedRx.items}
              onPrint={() => void openPrintablePrescriptionHtml("patient", selectedRx.id)}
            />
          </div>
        )}
      </Dialog>

      <PrescriptionVersionsDialog
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        prescriptionCode={versionsCode}
        versions={versions}
        loading={loadingVersions}
      />
    </div>
  );
}
