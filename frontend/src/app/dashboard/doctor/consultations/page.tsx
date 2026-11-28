"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Play, Plus, Save, Stethoscope } from "lucide-react";
import { ClinicalDocumentsPanel } from "@/components/clinical/ClinicalDocumentsPanel";
import { FollowUpPanel } from "@/components/clinical/FollowUpPanel";
import { VitalsRecorderPanel } from "@/components/clinical/VitalsRecorderPanel";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { ConfirmDialog, Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  completeStructuredConsultation,
  createDoctorFollowUp,
  downloadDoctorClinicalDocument,
  fetchStructuredConsultationWorkspace,
  recordConsultationVitals,
  saveConsultationClinicalDraft,
  startStructuredConsultation,
  updateDoctorFollowUp,
  uploadDoctorClinicalDocument,
} from "@/services/clinical.service";
import {
  createDoctorConsultation,
  fetchDoctorConsultations,
  fetchDoctorPatients,
} from "@/services/doctor.service";
import type {
  ClinicalDocumentCategory,
  ClinicalDocumentItem,
  StructuredConsultationDetail,
  VitalSignsCreateInput,
} from "@/types/clinical";
import type { DoctorConsultationItem, DoctorPatientSummary } from "@/types/doctor";
import type { ConsultationStatus } from "@/types/patient";

type WorkspaceTab = "CLINICAL" | "VITALS" | "DOCUMENTS" | "FOLLOW_UPS";

const STATUS_FILTER_OPTIONS = [
  { value: "", label: "All Consultations" },
  { value: "SCHEDULED", label: "Scheduled" },
  { value: "CHECKED_IN", label: "Checked In" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "DOCUMENTATION_PENDING", label: "Documentation Pending" },
  { value: "COMPLETED", label: "Completed" },
  { value: "FOLLOW_UP_NEEDED", label: "Follow-Up Needed" },
  { value: "CANCELLED", label: "Cancelled" },
];

function DoctorConsultationsInner() {
  const searchParams = useSearchParams();
  const requestedConsultId = searchParams.get("consultationId") ?? "";
  const requestedPatientId = searchParams.get("patientId") ?? "";
  const { pushToast } = useToast();

  const [consultations, setConsultations] = useState<DoctorConsultationItem[]>([]);
  const [patients, setPatients] = useState<DoctorPatientSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState<ConsultationStatus | "">("");
  const [activeId, setActiveId] = useState<string>(requestedConsultId);
  const [workspace, setWorkspace] = useState<StructuredConsultationDetail | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("CLINICAL");
  const [loading, setLoading] = useState(true);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [saving, setSaving] = useState(false);

  // Structured clinical documentation fields
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [hpi, setHpi] = useState("");
  const [medicalHistory, setMedicalHistory] = useState("");
  const [allergies, setAllergies] = useState("");
  const [observations, setObservations] = useState("");
  const [examNotes, setExamNotes] = useState("");
  const [assessment, setAssessment] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [treatmentNotes, setTreatmentNotes] = useState("");
  const [referralNotes, setReferralNotes] = useState("");
  const [followUpInstructions, setFollowUpInstructions] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [confirmCompleteTarget, setConfirmCompleteTarget] = useState<
    "COMPLETED" | "FOLLOW_UP_NEEDED" | null
  >(null);

  // New Consultation Modal
  const [createOpen, setCreateOpen] = useState(Boolean(requestedPatientId));
  const [newPatientId, setNewPatientId] = useState(requestedPatientId);
  const [newComplaint, setNewComplaint] = useState("");

  const hydrateWorkspace = useCallback((ws: StructuredConsultationDetail | null) => {
    setChiefComplaint(ws?.chief_complaint ?? "");
    setHpi(ws?.history_present_illness ?? "");
    setMedicalHistory(ws?.medical_history ?? "");
    setAllergies(ws?.allergies ?? "");
    setObservations(ws?.observations ?? "");
    setExamNotes(ws?.exam_notes ?? "");
    setAssessment(ws?.assessment ?? "");
    setDiagnosis(ws?.diagnosis ?? "");
    setTreatmentNotes(ws?.treatment_notes ?? "");
    setReferralNotes(ws?.referral_notes ?? "");
    setFollowUpInstructions(ws?.follow_up_instructions ?? "");
    setFollowUpDate(ws?.follow_up_date ?? "");
  }, []);

  const loadWorkspace = useCallback(
    async (consultationId: string) => {
      if (!consultationId) {
        setWorkspace(null);
        hydrateWorkspace(null);
        return;
      }
      setLoadingWorkspace(true);
      try {
        const ws = await fetchStructuredConsultationWorkspace(consultationId);
        setWorkspace(ws);
        hydrateWorkspace(ws);
      } catch (err) {
        pushToast({
          title: "Failed to load consultation workspace",
          description: extractApiErrorMessage(err),
          tone: "error",
        });
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [hydrateWorkspace, pushToast]
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [list, patList] = await Promise.all([
        fetchDoctorConsultations({ status_filter: statusFilter }),
        fetchDoctorPatients(),
      ]);
      setConsultations(list);
      setPatients(patList);
      const selected =
        list.find((c) => c.id === activeId) ?? (list.length > 0 ? list[0] : null);
      if (selected) {
        setActiveId(selected.id);
        await loadWorkspace(selected.id);
      } else {
        setWorkspace(null);
        hydrateWorkspace(null);
      }
    } catch (err) {
      pushToast({
        title: "Failed to load consultations",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, activeId, loadWorkspace, hydrateWorkspace, pushToast]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleSelectConsultation = async (id: string) => {
    setActiveId(id);
    await loadWorkspace(id);
  };

  const isLocked =
    workspace?.status === "COMPLETED" ||
    workspace?.status === "FOLLOW_UP_NEEDED" ||
    workspace?.status === "CANCELLED";

  const handleStartConsultation = async () => {
    if (!workspace) return;
    setSaving(true);
    try {
      const updated = await startStructuredConsultation(workspace.id);
      setWorkspace(updated);
      setConsultations((prev) =>
        prev.map((c) => (c.id === updated.id ? { ...c, status: updated.status } : c))
      );
      pushToast({ title: "Consultation moved to IN PROGRESS", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Cannot start consultation",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraft = async (
    e?: FormEvent,
    statusOverride?: "IN_PROGRESS" | "DOCUMENTATION_PENDING"
  ) => {
    e?.preventDefault();
    if (!workspace) return;
    setSaving(true);
    try {
      const updated = await saveConsultationClinicalDraft(workspace.id, {
        chief_complaint: chiefComplaint || null,
        history_present_illness: hpi || null,
        medical_history: medicalHistory || null,
        allergies: allergies || null,
        observations: observations || null,
        exam_notes: examNotes || null,
        assessment: assessment || null,
        diagnosis: diagnosis || null,
        treatment_notes: treatmentNotes || null,
        referral_notes: referralNotes || null,
        follow_up_instructions: followUpInstructions || null,
        follow_up_date: followUpDate || null,
        status: statusOverride,
      });
      setWorkspace(updated);
      hydrateWorkspace(updated);
      setConsultations((prev) =>
        prev.map((c) => (c.id === updated.id ? { ...c, status: updated.status } : c))
      );
      pushToast({ title: "Structured draft encrypted & saved", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Failed to save draft",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async () => {
    if (!workspace || !confirmCompleteTarget) return;
    setSaving(true);
    try {
      const updated = await completeStructuredConsultation(workspace.id, {
        confirm_completion: true,
        outcome_status: confirmCompleteTarget,
        chief_complaint: chiefComplaint || null,
        history_present_illness: hpi || null,
        medical_history: medicalHistory || null,
        allergies: allergies || null,
        observations: observations || null,
        exam_notes: examNotes || null,
        assessment: assessment || null,
        diagnosis: diagnosis || null,
        treatment_notes: treatmentNotes || null,
        referral_notes: referralNotes || null,
        follow_up_instructions: followUpInstructions || null,
        follow_up_date: followUpDate || null,
        create_summary_record: true,
      });
      setWorkspace(updated);
      hydrateWorkspace(updated);
      setConsultations((prev) =>
        prev.map((c) => (c.id === updated.id ? { ...c, status: updated.status } : c))
      );
      setConfirmCompleteTarget(null);
      pushToast({
        title: `Consultation finalized (${updated.status})`,
        description: "Versioned medical record snapshot & notification recorded.",
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Cannot finalize consultation",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateConsultation = async () => {
    if (!newPatientId) return;
    setSaving(true);
    try {
      const created = await createDoctorConsultation({
        patient_user_id: newPatientId,
        chief_complaint: newComplaint || undefined,
        status: "IN_PROGRESS",
      });
      setConsultations((prev) => [created, ...prev]);
      setActiveId(created.id);
      await loadWorkspace(created.id);
      setCreateOpen(false);
      setNewComplaint("");
      pushToast({ title: "Clinical encounter created", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Could not start consultation",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRecordVitals = async (input: VitalSignsCreateInput) => {
    if (!workspace) return;
    setSaving(true);
    try {
      await recordConsultationVitals(workspace.id, input);
      await loadWorkspace(workspace.id);
      pushToast({ title: "Vital signs recorded", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Invalid vital signs measurement",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadDoc = async (params: {
    file: File;
    title: string;
    category: ClinicalDocumentCategory;
    notes?: string;
  }) => {
    if (!workspace) return;
    setSaving(true);
    try {
      await uploadDoctorClinicalDocument({
        patient_user_id: workspace.patient_user_id,
        consultation_id: workspace.id,
        camp_id: workspace.camp_id,
        ...params,
      });
      await loadWorkspace(workspace.id);
      pushToast({ title: "Document encrypted & attached", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Document upload rejected",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadDoc = async (doc: ClinicalDocumentItem) => {
    try {
      await downloadDoctorClinicalDocument(doc.id, doc.original_filename);
    } catch (err) {
      pushToast({
        title: "Download failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-page-title">Structured Clinical Workspace</h1>
          <p className="text-sm text-ink-secondary">
            Manage encrypted SOAP documentation, vital sign trends, diagnostic
            attachments, and post-camp follow-up tracking.
          </p>
        </div>

        <Button
          size="sm"
          variant="primary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => setCreateOpen(true)}
        >
          New Consultation
        </Button>
      </div>

      <Alert
        variant="medical"
        title="Clinical Privacy & Immutability Protocol"
        description="Finalized consultations lock direct edits and generate versioned Medical Record snapshots. Corrections require an attributable author amendment."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard className="space-y-4 p-4 lg:col-span-4">
          <Select
            label="Filter Consultation Stage"
            options={STATUS_FILTER_OPTIONS}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ConsultationStatus | "")}
          />

          {loading ? (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          ) : consultations.length === 0 ? (
            <EmptyState
              icon={<Stethoscope className="h-5 w-5" />}
              title="No Consultations Found"
              description="Open a consultation from My Appointments or click New Consultation."
            />
          ) : (
            <div className="max-h-[640px] space-y-2 overflow-y-auto pr-1">
              {consultations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void handleSelectConsultation(c.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    c.id === activeId
                      ? "border-neon-cyan/50 bg-neon-cyan/10"
                      : "border-white/10 bg-deep-navy/60 hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-ink-primary">{c.patient_name}</p>
                    <Badge
                      tone={
                        c.status === "COMPLETED"
                          ? "emerald"
                          : c.status === "FOLLOW_UP_NEEDED"
                            ? "amber"
                            : c.status === "CANCELLED"
                              ? "crimson"
                              : "cyan"
                      }
                      label={c.status}
                    />
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {c.patient_code} · {new Date(c.consulted_at).toLocaleDateString()}
                  </p>
                </button>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard className="space-y-5 p-6 lg:col-span-8">
          {loadingWorkspace ? (
            <div className="flex justify-center py-12">
              <Spinner size="lg" />
            </div>
          ) : !workspace ? (
            <EmptyState
              icon={<Stethoscope className="h-5 w-5" />}
              title="Select a Consultation Encounter"
              description="Choose a patient encounter on the left to inspect or record structured clinical notes."
            />
          ) : (
            <>
              <div className="flex flex-col gap-3 border-b border-white/10 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-ink-primary">
                      {workspace.patient_name}
                    </h2>
                    <Badge tone="cyan" label={workspace.patient_code} />
                    {workspace.consultation_reference && (
                      <Badge tone="blue" label={workspace.consultation_reference} />
                    )}
                    <Badge tone="emerald" label={workspace.status} />
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {workspace.camp_title ? `${workspace.camp_title} · ` : ""}
                    Created {new Date(workspace.consulted_at).toLocaleString()}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(workspace.status === "SCHEDULED" ||
                    workspace.status === "CHECKED_IN") && (
                    <Button
                      size="sm"
                      variant="primary"
                      loading={saving}
                      leftIcon={<Play className="h-4 w-4" />}
                      onClick={() => void handleStartConsultation()}
                    >
                      Start Encounter
                    </Button>
                  )}
                  <Link
                    href={`/dashboard/doctor/prescriptions?patientId=${workspace.patient_user_id}&consultationId=${workspace.id}`}
                  >
                    <Button size="sm" variant="secondary">
                      Issue Prescription
                    </Button>
                  </Link>
                </div>
              </div>

              <Tabs
                layoutGroupId="doctor-consultation-tabs"
                activeId={activeTab}
                onChange={(id) => setActiveTab(id as WorkspaceTab)}
                ariaLabel="Consultation clinical sections"
                tabs={[
                  { id: "CLINICAL", label: "Clinical Notes" },
                  {
                    id: "VITALS",
                    label: `Vital Signs (${workspace.vitals_history.length})`,
                  },
                  { id: "DOCUMENTS", label: `Documents (${workspace.documents.length})` },
                  {
                    id: "FOLLOW_UPS",
                    label: `Follow-Ups (${workspace.follow_ups.length})`,
                  },
                ]}
              />

              {activeTab === "CLINICAL" && (
                <form onSubmit={(e) => void handleSaveDraft(e)} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Presenting Chief Complaint"
                      value={chiefComplaint}
                      onChange={(e) => setChiefComplaint(e.target.value)}
                      disabled={isLocked}
                    />
                    <Input
                      label="Known Allergies & Contraindications"
                      value={allergies}
                      onChange={(e) => setAllergies(e.target.value)}
                      disabled={isLocked}
                      placeholder="e.g. Penicillin anaphylaxis, NKDA"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Textarea
                      label="History of Present Illness (HPI)"
                      rows={3}
                      value={hpi}
                      onChange={(e) => setHpi(e.target.value)}
                      disabled={isLocked}
                    />
                    <Textarea
                      label="Relevant Medical History"
                      rows={3}
                      value={medicalHistory}
                      onChange={(e) => setMedicalHistory(e.target.value)}
                      disabled={isLocked}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Textarea
                      label="Clinical Observations"
                      rows={3}
                      value={observations}
                      onChange={(e) => setObservations(e.target.value)}
                      disabled={isLocked}
                    />
                    <Textarea
                      label="Physical Examination Findings"
                      rows={3}
                      value={examNotes}
                      onChange={(e) => setExamNotes(e.target.value)}
                      disabled={isLocked}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Textarea
                      label="Clinical Assessment"
                      rows={2}
                      value={assessment}
                      onChange={(e) => setAssessment(e.target.value)}
                      disabled={isLocked}
                    />
                    <Textarea
                      label="Working / Confirmed Diagnosis"
                      rows={2}
                      value={diagnosis}
                      onChange={(e) => setDiagnosis(e.target.value)}
                      disabled={isLocked}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Textarea
                      label="Treatment Plan & Recommendations"
                      rows={3}
                      value={treatmentNotes}
                      onChange={(e) => setTreatmentNotes(e.target.value)}
                      disabled={isLocked}
                    />
                    <Textarea
                      label="Referral / Specialist Guidance (Optional)"
                      rows={3}
                      value={referralNotes}
                      onChange={(e) => setReferralNotes(e.target.value)}
                      disabled={isLocked}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <Input
                        label="Follow-Up Care Instructions"
                        value={followUpInstructions}
                        onChange={(e) => setFollowUpInstructions(e.target.value)}
                        disabled={isLocked}
                      />
                    </div>
                    <Input
                      label="Follow-Up Target Date"
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      disabled={isLocked}
                    />
                  </div>

                  {!isLocked && (
                    <div className="flex flex-wrap justify-end gap-3 border-t border-white/10 pt-4">
                      <Button
                        type="submit"
                        variant="secondary"
                        loading={saving}
                        leftIcon={<Save className="h-4 w-4" />}
                      >
                        Save Draft
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        loading={saving}
                        onClick={() =>
                          void handleSaveDraft(undefined, "DOCUMENTATION_PENDING")
                        }
                      >
                        Mark Documentation Pending
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setConfirmCompleteTarget("FOLLOW_UP_NEEDED")}
                      >
                        Finalize w/ Follow-Up
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        leftIcon={<CheckCircle2 className="h-4 w-4" />}
                        onClick={() => setConfirmCompleteTarget("COMPLETED")}
                      >
                        Complete Consultation
                      </Button>
                    </div>
                  )}
                </form>
              )}

              {activeTab === "VITALS" && (
                <VitalsRecorderPanel
                  vitals={workspace.vitals_history}
                  canRecord={!isLocked}
                  saving={saving}
                  onRecord={handleRecordVitals}
                />
              )}

              {activeTab === "DOCUMENTS" && (
                <ClinicalDocumentsPanel
                  documents={workspace.documents}
                  canUpload
                  uploading={saving}
                  onUpload={handleUploadDoc}
                  onDownload={handleDownloadDoc}
                />
              )}

              {activeTab === "FOLLOW_UPS" && (
                <FollowUpPanel
                  followUps={workspace.follow_ups}
                  roleMode="DOCTOR"
                  saving={saving}
                  onCreate={async (fuPayload) => {
                    setSaving(true);
                    try {
                      await createDoctorFollowUp({
                        patient_user_id: workspace.patient_user_id,
                        consultation_id: workspace.id,
                        camp_id: workspace.camp_id,
                        ...fuPayload,
                      });
                      await loadWorkspace(workspace.id);
                      pushToast({
                        title: "Follow-up tracked & patient notified",
                        tone: "success",
                      });
                    } catch (err) {
                      pushToast({
                        title: "Failed to add follow-up",
                        description: extractApiErrorMessage(err),
                        tone: "error",
                      });
                    } finally {
                      setSaving(false);
                    }
                  }}
                  onSendReminder={async (id) => {
                    await updateDoctorFollowUp(id, { send_reminder: true });
                    await loadWorkspace(workspace.id);
                    pushToast({ title: "Reminder dispatched", tone: "success" });
                  }}
                  onUpdateStatus={async (id, st) => {
                    await updateDoctorFollowUp(id, { status: st });
                    await loadWorkspace(workspace.id);
                  }}
                />
              )}
            </>
          )}
        </GlassCard>
      </div>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Start New Consultation"
        description="Begin a structured encounter with an authorized patient."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={saving}
              disabled={!newPatientId}
              onClick={() => void handleCreateConsultation()}
            >
              Start Consultation
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Select
            label="Authorized Patient"
            placeholder="Select patient..."
            options={patients.map((p) => ({
              value: p.user_id,
              label: `${p.full_name} (${p.patient_code})`,
            }))}
            value={newPatientId}
            onChange={(e) => setNewPatientId(e.target.value)}
          />
          <Input
            label="Chief Complaint (Optional)"
            placeholder="Presenting symptom or intake note"
            value={newComplaint}
            onChange={(e) => setNewComplaint(e.target.value)}
          />
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(confirmCompleteTarget)}
        onClose={() => setConfirmCompleteTarget(null)}
        onConfirm={() => void handleComplete()}
        title={
          confirmCompleteTarget === "FOLLOW_UP_NEEDED"
            ? "Finalize Consultation with Follow-Up Needed?"
            : "Confirm Structured Consultation Completion?"
        }
        description="Generates an immutable summary Medical Record (v1), updates linked appointment status, and notifies the patient."
        confirmLabel="Confirm & Finalize"
      />
    </div>
  );
}

export default function DoctorConsultationsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      }
    >
      <DoctorConsultationsInner />
    </Suspense>
  );
}
