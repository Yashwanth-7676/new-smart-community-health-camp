"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Download,
  Edit3,
  Eye,
  History,
  Pill,
  Plus,
  Printer,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { PrescriptionPrintDocument } from "@/components/prescriptions/PrescriptionPrintDocument";
import { PrescriptionVersionsDialog } from "@/components/prescriptions/PrescriptionVersionsDialog";
import { Tabs } from "@/components/layout/Tabs";
import { Button, IconButton } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  downloadProtectedDoctorFile,
  fetchDoctorConsultations,
  fetchDoctorPatients,
} from "@/services/doctor.service";
import {
  amendIssuedPrescription,
  cancelDoctorPrescription,
  createStructuredPrescription,
  fetchDoctorPatientPrescriptionsHistory,
  fetchDoctorPrescriptionsFiltered,
  fetchDoctorPrescriptionVersions,
  issuePrescriptionDraft,
  openPrintablePrescriptionHtml,
  updatePrescriptionDraft,
} from "@/services/prescription.service";
import type {
  DoctorConsultationItem,
  DoctorPatientSummary,
  DoctorPrescriptionItem,
  DoctorPrescriptionMedicationInput,
  PrescriptionStatus,
} from "@/types/doctor";
import type { PrescriptionVersionItem } from "@/types/prescription";

interface MedicationDraft {
  medication_name: string;
  strength: string;
  formulation: string;
  dose_amount: string;
  dose_unit: string;
  dosage: string;
  frequency: string;
  duration_days: string;
  quantity: string;
  route: string;
  instructions: string;
  item_notes: string;
}

const emptyMedication = (): MedicationDraft => ({
  medication_name: "",
  strength: "",
  formulation: "Tablet",
  dose_amount: "",
  dose_unit: "mg",
  dosage: "",
  frequency: "",
  duration_days: "7",
  quantity: "",
  route: "Oral",
  instructions: "",
  item_notes: "",
});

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

const FORMULATION_OPTIONS = [
  { value: "Tablet", label: "Tablet" },
  { value: "Capsule", label: "Capsule" },
  { value: "Syrup", label: "Syrup / Solution" },
  { value: "Cream", label: "Topical Cream / Ointment" },
  { value: "Inhaler", label: "Inhaler" },
  { value: "Drops", label: "Drops" },
  { value: "Injection", label: "Injection" },
  { value: "Other", label: "Other Formulation" },
];

const ROUTE_OPTIONS = [
  { value: "Oral", label: "Oral" },
  { value: "Topical", label: "Topical" },
  { value: "Inhalation", label: "Inhalation" },
  { value: "Sublingual", label: "Sublingual" },
  { value: "Intramuscular", label: "Intramuscular" },
  { value: "Ophthalmic", label: "Ophthalmic" },
  { value: "Otic", label: "Otic" },
];

function DoctorPrescriptionsInner() {
  const searchParams = useSearchParams();
  const initialPatientId = searchParams.get("patientId") ?? "";
  const initialConsultId = searchParams.get("consultationId") ?? "";
  const { pushToast } = useToast();

  const [tab, setTab] = useState<"COMPOSER" | "ARCHIVE" | "PATIENT_HISTORY">("COMPOSER");
  const [prescriptions, setPrescriptions] = useState<DoctorPrescriptionItem[]>([]);
  const [patientHistory, setPatientHistory] = useState<DoctorPrescriptionItem[]>([]);
  const [patients, setPatients] = useState<DoctorPatientSummary[]>([]);
  const [consultations, setConsultations] = useState<DoctorConsultationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Filters on archive
  const [statusFilter, setStatusFilter] = useState<PrescriptionStatus | "">("");
  const [searchQuery, setSearchQuery] = useState("");

  // Composer / Draft / Amend state
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [patientId, setPatientId] = useState(initialPatientId);
  const [consultationId, setConsultationId] = useState(initialConsultId);
  const [expiresDays, setExpiresDays] = useState("30");
  const [generalInstructions, setGeneralInstructions] = useState("");
  const [clinicianNotes, setClinicianNotes] = useState("");
  const [meds, setMeds] = useState<MedicationDraft[]>([emptyMedication()]);

  // Preview, Amend, Cancel, Versions modals
  const [previewOpen, setPreviewOpen] = useState(false);
  const [printRx, setPrintRx] = useState<DoctorPrescriptionItem | null>(null);
  const [amendRx, setAmendRx] = useState<DoctorPrescriptionItem | null>(null);
  const [amendReason, setAmendReason] = useState("");
  const [amendMeds, setAmendMeds] = useState<MedicationDraft[]>([]);
  const [amendGeneralInstr, setAmendGeneralInstr] = useState("");
  const [cancelRx, setCancelRx] = useState<DoctorPrescriptionItem | null>(null);
  const [cancelReason, setCancelReason] = useState("");

  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versionsCode, setVersionsCode] = useState("");
  const [versions, setVersions] = useState<PrescriptionVersionItem[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rxList, patList, consultList] = await Promise.all([
        fetchDoctorPrescriptionsFiltered({
          status_filter: statusFilter,
          search: searchQuery,
        }),
        fetchDoctorPatients(),
        fetchDoctorConsultations(),
      ]);
      setPrescriptions(rxList);
      setPatients(patList);
      setConsultations(consultList);
    } catch (err) {
      pushToast({
        title: "Failed to load prescriptions",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery, pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!patientId || tab !== "PATIENT_HISTORY") {
      return;
    }
    fetchDoctorPatientPrescriptionsHistory(patientId)
      .then(setPatientHistory)
      .catch(() => setPatientHistory([]));
  }, [patientId, tab]);

  const patientConsultations = consultations.filter(
    (c) => !patientId || c.patient_user_id === patientId
  );

  const updateMed = (index: number, patch: Partial<MedicationDraft>) => {
    setMeds((prev) => prev.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  };

  const toApiItems = (
    list: MedicationDraft[]
  ): DoctorPrescriptionMedicationInput[] | null => {
    const cleaned: DoctorPrescriptionMedicationInput[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const m = list[i];
      const days = Number(m.duration_days);
      const composedDosage =
        m.dosage.trim() ||
        (m.dose_amount.trim() && m.dose_unit.trim()
          ? `${m.dose_amount.trim()} ${m.dose_unit.trim()}`
          : "");
      if (
        m.medication_name.trim().length < 2 ||
        !composedDosage ||
        !m.frequency.trim() ||
        !Number.isFinite(days) ||
        days < 1
      ) {
        pushToast({
          title: `Medication #${i + 1} incomplete`,
          description:
            "Provide clinician-entered medication name, dosage, frequency, and duration (days >= 1).",
          tone: "warning",
        });
        return null;
      }
      if (m.dose_amount.trim() && Number(m.dose_amount) <= 0) {
        pushToast({
          title: `Medication #${i + 1} invalid dose`,
          description: "Dose amount must be positive.",
          tone: "warning",
        });
        return null;
      }
      cleaned.push({
        medication_name: m.medication_name.trim(),
        strength: m.strength.trim() || undefined,
        formulation: m.formulation.trim() || undefined,
        dose_amount: m.dose_amount.trim() || undefined,
        dose_unit: m.dose_unit.trim() || undefined,
        dosage: composedDosage,
        frequency: m.frequency.trim(),
        duration_days: Math.round(days),
        quantity: m.quantity.trim() || undefined,
        route: m.route.trim() || "Oral",
        instructions: m.instructions.trim() || undefined,
        item_notes: m.item_notes.trim() || undefined,
      });
    }
    return cleaned;
  };

  const resetComposer = () => {
    setEditingDraftId(null);
    setMeds([emptyMedication()]);
    setGeneralInstructions("");
    setClinicianNotes("");
  };

  const handleSaveOrIssue = async (saveAsDraft: boolean) => {
    if (!patientId) {
      pushToast({ title: "Select an authorized patient first", tone: "warning" });
      return;
    }
    const items = toApiItems(meds);
    if (!items) return;

    setSaving(true);
    try {
      const exp = Number(expiresDays);
      if (editingDraftId) {
        await updatePrescriptionDraft(editingDraftId, {
          consultation_id: consultationId || null,
          general_instructions: generalInstructions.trim() || undefined,
          clinician_notes: clinicianNotes.trim() || undefined,
          expires_days: Number.isFinite(exp) && exp >= 1 ? Math.round(exp) : undefined,
          items,
        });
        if (!saveAsDraft) {
          const issued = await issuePrescriptionDraft(editingDraftId);
          pushToast({
            title: `Draft ${issued.prescription_code} finalized & issued`,
            tone: "success",
          });
        } else {
          pushToast({ title: "Prescription draft updated", tone: "success" });
        }
      } else {
        const created = await createStructuredPrescription({
          patient_user_id: patientId,
          consultation_id: consultationId || null,
          general_instructions: generalInstructions.trim() || undefined,
          clinician_notes: clinicianNotes.trim() || undefined,
          expires_days: Number.isFinite(exp) && exp >= 1 ? Math.round(exp) : undefined,
          save_as_draft: saveAsDraft,
          items,
        });
        pushToast({
          title: saveAsDraft
            ? `Draft ${created.prescription_code} saved`
            : `Prescription ${created.prescription_code} issued`,
          tone: "success",
        });
      }
      setPreviewOpen(false);
      resetComposer();
      await loadAll();
    } catch (err) {
      pushToast({
        title: "Prescription action failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const loadDraftIntoComposer = (rx: DoctorPrescriptionItem) => {
    setEditingDraftId(rx.id);
    setPatientId(rx.patient_user_id);
    setConsultationId(rx.consultation_id ?? "");
    setGeneralInstructions(rx.general_instructions ?? "");
    setClinicianNotes(rx.clinician_notes ?? "");
    setMeds(
      rx.items.map((m) => ({
        medication_name: m.medication_name,
        strength: m.strength ?? "",
        formulation: m.formulation ?? "Tablet",
        dose_amount: m.dose_amount ?? "",
        dose_unit: m.dose_unit ?? "mg",
        dosage: m.dosage,
        frequency: m.frequency,
        duration_days: String(m.duration_days),
        quantity: m.quantity ?? "",
        route: m.route ?? "Oral",
        instructions: m.instructions ?? "",
        item_notes: m.item_notes ?? "",
      }))
    );
    setTab("COMPOSER");
  };

  const openAmendModal = (rx: DoctorPrescriptionItem) => {
    setAmendRx(rx);
    setAmendReason("");
    setAmendGeneralInstr(rx.general_instructions ?? "");
    setAmendMeds(
      rx.items.map((m) => ({
        medication_name: m.medication_name,
        strength: m.strength ?? "",
        formulation: m.formulation ?? "Tablet",
        dose_amount: m.dose_amount ?? "",
        dose_unit: m.dose_unit ?? "mg",
        dosage: m.dosage,
        frequency: m.frequency,
        duration_days: String(m.duration_days),
        quantity: m.quantity ?? "",
        route: m.route ?? "Oral",
        instructions: m.instructions ?? "",
        item_notes: m.item_notes ?? "",
      }))
    );
  };

  const handleConfirmAmend = async () => {
    if (!amendRx) return;
    if (amendReason.trim().length < 3) {
      pushToast({
        title: "Amendment reason required",
        description: "Enter an explicit clinical rationale (minimum 3 characters).",
        tone: "warning",
      });
      return;
    }
    const items = toApiItems(amendMeds);
    if (!items) return;

    setSaving(true);
    try {
      const updated = await amendIssuedPrescription(amendRx.id, {
        amendment_reason: amendReason.trim(),
        general_instructions: amendGeneralInstr.trim() || undefined,
        items,
      });
      setAmendRx(null);
      await loadAll();
      pushToast({
        title: `Prescription ${updated.prescription_code} amended (v${updated.version_number})`,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Amendment failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelRx || cancelReason.trim().length < 3) {
      pushToast({
        title: "Cancellation reason required",
        description: "Document why this prescription is cancelled.",
        tone: "warning",
      });
      return;
    }
    setSaving(true);
    try {
      await cancelDoctorPrescription(cancelRx.id, cancelReason.trim());
      setCancelRx(null);
      setCancelReason("");
      await loadAll();
      pushToast({ title: "Prescription cancelled & patient notified", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Cancellation failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const openVersions = async (rx: DoctorPrescriptionItem) => {
    setVersionsCode(rx.prescription_code);
    setVersionsOpen(true);
    setLoadingVersions(true);
    try {
      const data = await fetchDoctorPrescriptionVersions(rx.id);
      setVersions(data);
    } catch (err) {
      pushToast({
        title: "Unable to load versions",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoadingVersions(false);
    }
  };

  const selectedPatient = patients.find((p) => p.user_id === patientId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Digital Prescription &amp; Medication Studio</h1>
        <p className="text-sm text-ink-secondary">
          Author structured clinician prescriptions, review incomplete fields, manage
          drafts and controlled amendments, and generate printable A4 orders.
        </p>
      </div>

      <Alert
        variant="medical"
        title="Clinician-Authored Governance Notice"
        description="Prescriptions require direct clinician entry and confirmation. No doses, strengths, or substitutions are automatically inferred or generated."
      />

      <Tabs
        layoutGroupId="doctor-rx-tabs"
        activeId={tab}
        onChange={(id) => setTab(id as "COMPOSER" | "ARCHIVE" | "PATIENT_HISTORY")}
        ariaLabel="Prescription management tabs"
        tabs={[
          {
            id: "COMPOSER",
            label: editingDraftId ? "Edit Draft Order" : "Compose Order",
          },
          { id: "ARCHIVE", label: `All Prescriptions (${prescriptions.length})` },
          { id: "PATIENT_HISTORY", label: "Patient Med History" },
        ]}
      />

      {tab === "COMPOSER" && (
        <GlassCard className="space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-bold text-ink-primary">
                {editingDraftId
                  ? "Editing Draft Prescription"
                  : "New Structured Prescription"}
              </h2>
              {editingDraftId && (
                <Button size="sm" variant="ghost" onClick={resetComposer}>
                  Clear Draft Mode
                </Button>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={() => setMeds((prev) => [...prev, emptyMedication()])}
            >
              Add Medication Line
            </Button>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <Select
              label="Authorized Patient"
              required
              placeholder="Select patient..."
              options={patients.map((p) => ({
                value: p.user_id,
                label: `${p.full_name} (${p.patient_code})`,
              }))}
              value={patientId}
              onChange={(e) => {
                setPatientId(e.target.value);
                setConsultationId("");
              }}
            />
            <Select
              label="Consultation Link (Optional)"
              placeholder="Standalone order"
              options={patientConsultations.map((c) => ({
                value: c.id,
                label: `${c.diagnosis || c.chief_complaint || "Consultation"} (${new Date(c.consulted_at).toLocaleDateString()})`,
              }))}
              value={consultationId}
              onChange={(e) => setConsultationId(e.target.value)}
            />
            <Input
              label="Explicit Validity Window (Days)"
              type="number"
              min={1}
              max={365}
              value={expiresDays}
              onChange={(e) => setExpiresDays(e.target.value)}
            />
          </div>

          <div className="space-y-4">
            {meds.map((med, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-xl border border-white/10 bg-obsidian/75 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-neon-cyan">
                    Medication Entry #{idx + 1}
                  </span>
                  {meds.length > 1 && (
                    <IconButton
                      aria-label="Remove medication line"
                      variant="ghost"
                      size="sm"
                      icon={<Trash2 className="h-4 w-4 text-rose-300" />}
                      onClick={() => setMeds((prev) => prev.filter((_, i) => i !== idx))}
                    />
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Input
                    label="Medication Name *"
                    required
                    placeholder="Clinician-entered name"
                    value={med.medication_name}
                    onChange={(e) => updateMed(idx, { medication_name: e.target.value })}
                  />
                  <Input
                    label="Strength"
                    placeholder="e.g. 500 mg"
                    value={med.strength}
                    onChange={(e) => updateMed(idx, { strength: e.target.value })}
                  />
                  <Select
                    label="Formulation"
                    options={FORMULATION_OPTIONS}
                    value={med.formulation}
                    onChange={(e) => updateMed(idx, { formulation: e.target.value })}
                  />
                  <Select
                    label="Route *"
                    options={ROUTE_OPTIONS}
                    value={med.route}
                    onChange={(e) => updateMed(idx, { route: e.target.value })}
                  />
                  <Input
                    label="Dose Amount"
                    placeholder="e.g. 1 or 500"
                    value={med.dose_amount}
                    onChange={(e) => updateMed(idx, { dose_amount: e.target.value })}
                  />
                  <Input
                    label="Dose Unit"
                    placeholder="mg, ml, tablet, puff"
                    value={med.dose_unit}
                    onChange={(e) => updateMed(idx, { dose_unit: e.target.value })}
                  />
                  <Input
                    label="Display Dosage *"
                    placeholder="e.g. 1 tablet (500 mg)"
                    value={med.dosage}
                    onChange={(e) => updateMed(idx, { dosage: e.target.value })}
                  />
                  <Input
                    label="Frequency *"
                    required
                    placeholder="e.g. Twice daily"
                    value={med.frequency}
                    onChange={(e) => updateMed(idx, { frequency: e.target.value })}
                  />
                  <Input
                    label="Duration (Days) *"
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={med.duration_days}
                    onChange={(e) => updateMed(idx, { duration_days: e.target.value })}
                  />
                  <Input
                    label="Dispense Quantity"
                    placeholder="e.g. 14 tablets"
                    value={med.quantity}
                    onChange={(e) => updateMed(idx, { quantity: e.target.value })}
                  />
                  <div className="sm:col-span-2">
                    <Input
                      label="Patient Administration Instructions"
                      placeholder="e.g. Take after meals with water"
                      value={med.instructions}
                      onChange={(e) => updateMed(idx, { instructions: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Textarea
              label="Patient-Facing Counseling Instructions"
              rows={2}
              placeholder="Hydration, follow-up instructions, warning guidance..."
              value={generalInstructions}
              onChange={(e) => setGeneralInstructions(e.target.value)}
            />
            <Textarea
              label="Clinician-Only Private Notes (Encrypted — Hidden from Patient)"
              rows={2}
              placeholder="Internal clinical rationale not included on patient summary..."
              value={clinicianNotes}
              onChange={(e) => setClinicianNotes(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-white/10 pt-4">
            <Button
              variant="secondary"
              loading={saving}
              leftIcon={<Save className="h-4 w-4" />}
              onClick={() => void handleSaveOrIssue(true)}
            >
              {editingDraftId ? "Update Draft" : "Save as Draft"}
            </Button>
            <Button
              variant="outline"
              leftIcon={<Eye className="h-4 w-4" />}
              onClick={() => {
                if (patientId && toApiItems(meds)) setPreviewOpen(true);
              }}
            >
              Preview A4 Document
            </Button>
            <Button
              variant="primary"
              loading={saving}
              leftIcon={<Send className="h-4 w-4" />}
              onClick={() => {
                if (patientId && toApiItems(meds)) setPreviewOpen(true);
              }}
            >
              Review &amp; Issue
            </Button>
          </div>
        </GlassCard>
      )}

      {tab === "ARCHIVE" && (
        <div className="space-y-4">
          <GlassCard className="grid gap-3 p-4 md:grid-cols-2">
            <Input
              label="Search Prescriptions"
              placeholder="RX code, patient name, or medication..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <Select
              label="Lifecycle Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as PrescriptionStatus | "")}
              options={[
                { value: "", label: "All Statuses" },
                { value: "DRAFT", label: "Drafts" },
                { value: "ISSUED", label: "Issued" },
                { value: "AMENDED", label: "Amended" },
                { value: "CANCELLED", label: "Cancelled" },
                { value: "EXPIRED", label: "Expired" },
              ]}
            />
          </GlassCard>

          {loading ? (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          ) : prescriptions.length === 0 ? (
            <EmptyState
              icon={<Pill className="h-5 w-5" />}
              title="No Prescriptions Found"
              description="Create a structured digital prescription in the Compose Order tab."
            />
          ) : (
            prescriptions.map((rx) => (
              <GlassCard key={rx.id} className="space-y-3 p-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base font-bold text-ink-primary">
                        {rx.prescription_code}
                      </span>
                      <Badge
                        tone={STATUS_TONE[rx.status ?? "ISSUED"]}
                        label={`${rx.status ?? "ISSUED"} · v${rx.version_number ?? 1}`}
                      />
                      <Badge
                        tone="cyan"
                        label={`${rx.patient_name} (${rx.patient_code})`}
                      />
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                      <ShieldCheck className="h-3.5 w-3.5 text-clinical-emerald" />
                      {new Date(rx.issued_at).toLocaleString()}
                      {rx.camp_title ? ` · ${rx.camp_title}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {rx.status === "DRAFT" ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                          onClick={() => loadDraftIntoComposer(rx)}
                        >
                          Edit Draft
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          leftIcon={<Send className="h-3.5 w-3.5" />}
                          onClick={async () => {
                            await issuePrescriptionDraft(rx.id);
                            await loadAll();
                            pushToast({ title: "Prescription issued", tone: "success" });
                          }}
                        >
                          Issue Order
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          leftIcon={<History className="h-3.5 w-3.5" />}
                          onClick={() => void openVersions(rx)}
                        >
                          Versions
                        </Button>
                        {(rx.status === "ISSUED" || rx.status === "AMENDED") && (
                          <Button
                            size="sm"
                            variant="outline"
                            leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                            onClick={() => openAmendModal(rx)}
                          >
                            Amend
                          </Button>
                        )}
                        {rx.status !== "CANCELLED" && (
                          <Button
                            size="sm"
                            variant="ghost"
                            leftIcon={<XCircle className="h-3.5 w-3.5 text-rose-300" />}
                            onClick={() => setCancelRx(rx)}
                          >
                            Cancel
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon={<Printer className="h-3.5 w-3.5" />}
                          onClick={() => setPrintRx(rx)}
                        >
                          Print
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          leftIcon={<Download className="h-3.5 w-3.5" />}
                          onClick={() =>
                            void downloadProtectedDoctorFile(
                              `/doctor/prescriptions/${rx.id}/download`,
                              `${rx.prescription_code}.txt`
                            )
                          }
                        >
                          TXT
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {rx.incomplete_warnings && rx.incomplete_warnings.length > 0 && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div>{rx.incomplete_warnings.join(" ")}</div>
                  </div>
                )}

                <div className="grid gap-2.5 md:grid-cols-2">
                  {rx.items.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-clinical-border bg-soft-bg p-3 text-xs"
                    >
                      <p className="font-semibold text-ink-primary">
                        {item.medication_name}
                        {item.strength ? ` (${item.strength})` : ""} · {item.dosage}
                      </p>
                      <p className="mt-0.5 text-neon-cyan">
                        {item.frequency} · {item.duration_days} days ·{" "}
                        {item.route || "Oral"}
                        {item.quantity ? ` · Qty: ${item.quantity}` : ""}
                      </p>
                      {item.instructions && (
                        <p className="mt-1 text-ink-muted">{item.instructions}</p>
                      )}
                    </div>
                  ))}
                </div>
              </GlassCard>
            ))
          )}
        </div>
      )}

      {tab === "PATIENT_HISTORY" && (
        <div className="space-y-4">
          <GlassCard className="p-4">
            <Select
              label="Authorized Patient for Medication Review"
              placeholder="Choose patient..."
              options={patients.map((p) => ({
                value: p.user_id,
                label: `${p.full_name} (${p.patient_code})`,
              }))}
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
            />
          </GlassCard>

          {!patientId ? (
            <EmptyState
              icon={<Pill className="h-5 w-5" />}
              title="Select an Authorized Patient"
              description="Inspect previously issued, amended, or cancelled prescriptions across camps."
            />
          ) : patientHistory.length === 0 ? (
            <EmptyState
              icon={<Pill className="h-5 w-5" />}
              title="No Prescription History Recorded"
              description="No non-draft clinician prescriptions recorded for this patient yet."
            />
          ) : (
            patientHistory.map((rx) => (
              <GlassCard key={rx.id} className="space-y-2 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-ink-primary">
                      {rx.prescription_code}
                    </span>
                    <Badge
                      tone={STATUS_TONE[rx.status ?? "ISSUED"]}
                      label={`${rx.status ?? "ISSUED"} · v${rx.version_number ?? 1}`}
                    />
                  </div>
                  <span className="text-ink-muted">
                    {rx.doctor_name} · {new Date(rx.issued_at).toLocaleDateString()}
                  </span>
                </div>
                {rx.items.map((m) => (
                  <p key={m.id} className="text-ink-secondary">
                    • <strong className="text-ink-primary">{m.medication_name}</strong> —{" "}
                    {m.dosage}, {m.frequency} ({m.duration_days} days)
                  </p>
                ))}
              </GlassCard>
            ))
          )}
        </div>
      )}

      {/* Preview & Confirm Issuance Modal */}
      <Dialog
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Confirm Digital Prescription Issuance"
        className="max-w-3xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPreviewOpen(false)}>
              Back to Edit
            </Button>
            <Button
              variant="secondary"
              loading={saving}
              onClick={() => void handleSaveOrIssue(true)}
            >
              Save Draft Only
            </Button>
            <Button
              variant="primary"
              loading={saving}
              onClick={() => void handleSaveOrIssue(false)}
            >
              Confirm &amp; Issue Prescription
            </Button>
          </>
        }
      >
        <PrescriptionPrintDocument
          prescriptionCode={editingDraftId ? "DRAFT-UPDATE" : "PREVIEW-DRAFT"}
          status="PREVIEW"
          versionNumber={1}
          issuedAt={new Date().toISOString()}
          patientName={selectedPatient?.full_name ?? "Selected Patient"}
          patientCode={selectedPatient?.patient_code ?? ""}
          doctorName="Authorizing Verified Physician"
          generalInstructions={generalInstructions}
          items={meds.map((m) => ({
            medication_name: m.medication_name,
            strength: m.strength || null,
            formulation: m.formulation || null,
            dosage:
              m.dosage ||
              (m.dose_amount ? `${m.dose_amount} ${m.dose_unit}` : "Specified"),
            frequency: m.frequency,
            duration_days: Number(m.duration_days) || 1,
            quantity: m.quantity || null,
            route: m.route || "Oral",
            instructions: m.instructions || null,
          }))}
        />
      </Dialog>

      {/* Printable View Modal */}
      <Dialog
        open={Boolean(printRx)}
        onClose={() => setPrintRx(null)}
        title="Printable Prescription Document"
        className="max-w-3xl"
      >
        {printRx && (
          <PrescriptionPrintDocument
            prescriptionCode={printRx.prescription_code}
            status={printRx.status ?? "ISSUED"}
            versionNumber={printRx.version_number ?? 1}
            issuedAt={printRx.issued_at}
            expiresAt={printRx.expires_at}
            patientName={printRx.patient_name}
            patientCode={printRx.patient_code}
            doctorName={printRx.doctor_name}
            campTitle={printRx.camp_title}
            generalInstructions={printRx.general_instructions}
            amendmentReason={printRx.amendment_reason}
            cancellationReason={printRx.cancellation_reason}
            items={printRx.items}
            onPrint={() => void openPrintablePrescriptionHtml("doctor", printRx.id)}
          />
        )}
      </Dialog>

      {/* Controlled Amendment Modal */}
      <Dialog
        open={Boolean(amendRx)}
        onClose={() => setAmendRx(null)}
        title={`Amend Issued Prescription ${amendRx?.prescription_code ?? ""}`}
        description="Creates a new version snapshot while preserving every prior issued order immutably."
        className="max-w-2xl"
      >
        <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
          <Input
            label="Mandatory Amendment Audit Reason *"
            required
            placeholder="Reason for adjusting dose, duration, or medication line"
            value={amendReason}
            onChange={(e) => setAmendReason(e.target.value)}
          />
          {amendMeds.map((m, idx) => (
            <div
              key={idx}
              className="grid gap-2 rounded-xl border border-white/10 bg-obsidian/75 p-3 sm:grid-cols-2"
            >
              <Input
                label="Medication"
                value={m.medication_name}
                onChange={(e) =>
                  setAmendMeds((prev) =>
                    prev.map((x, i) =>
                      i === idx ? { ...x, medication_name: e.target.value } : x
                    )
                  )
                }
              />
              <Input
                label="Dosage"
                value={m.dosage}
                onChange={(e) =>
                  setAmendMeds((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, dosage: e.target.value } : x))
                  )
                }
              />
              <Input
                label="Frequency"
                value={m.frequency}
                onChange={(e) =>
                  setAmendMeds((prev) =>
                    prev.map((x, i) =>
                      i === idx ? { ...x, frequency: e.target.value } : x
                    )
                  )
                }
              />
              <Input
                label="Duration (Days)"
                type="number"
                value={m.duration_days}
                onChange={(e) =>
                  setAmendMeds((prev) =>
                    prev.map((x, i) =>
                      i === idx ? { ...x, duration_days: e.target.value } : x
                    )
                  )
                }
              />
            </div>
          ))}
          <Textarea
            label="Updated Counseling Instructions"
            rows={2}
            value={amendGeneralInstr}
            onChange={(e) => setAmendGeneralInstr(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAmendRx(null)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={() => void handleConfirmAmend()}>
              Commit Amended Version
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Cancel Prescription Modal */}
      <Dialog
        open={Boolean(cancelRx)}
        onClose={() => setCancelRx(null)}
        title={`Cancel Prescription ${cancelRx?.prescription_code ?? ""}`}
        description="Records a permanent cancellation audit snapshot and notifies the patient."
      >
        <div className="space-y-4">
          <Textarea
            label="Mandatory Cancellation Reason *"
            rows={3}
            required
            placeholder="Adverse sensitivity reported, superseded order, or entry error..."
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setCancelRx(null)}>
              Keep Active
            </Button>
            <Button
              variant="primary"
              loading={saving}
              onClick={() => void handleConfirmCancel()}
            >
              Confirm Cancellation
            </Button>
          </div>
        </div>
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

export default function DoctorPrescriptionsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      }
    >
      <DoctorPrescriptionsInner />
    </Suspense>
  );
}
