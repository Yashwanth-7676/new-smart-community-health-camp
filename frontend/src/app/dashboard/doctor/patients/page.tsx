"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileHeart, Pill, ShieldCheck, Stethoscope, UserCheck } from "lucide-react";
import { ClinicalDocumentsPanel } from "@/components/clinical/ClinicalDocumentsPanel";
import { FollowUpPanel } from "@/components/clinical/FollowUpPanel";
import { MedicalTimelinePanel } from "@/components/clinical/MedicalTimelinePanel";
import { RecordVersionsDialog } from "@/components/clinical/RecordVersionsDialog";
import { VitalsRecorderPanel } from "@/components/clinical/VitalsRecorderPanel";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  createDoctorFollowUp,
  downloadDoctorClinicalDocument,
  fetchDoctorPatientTimeline,
  fetchDoctorRecordVersions,
  recordDoctorPatientVitals,
  updateDoctorFollowUp,
  uploadDoctorClinicalDocument,
} from "@/services/clinical.service";
import {
  fetchDoctorPatients,
  fetchDoctorPatientWorkspace,
} from "@/services/doctor.service";
import type {
  ClinicalDocumentCategory,
  MedicalRecordVersionItem,
  PatientMedicalTimelineResponse,
  VitalSignsCreateInput,
} from "@/types/clinical";
import type { DoctorPatientSummary, DoctorPatientWorkspace } from "@/types/doctor";

type PatientWorkspaceTab =
  | "TIMELINE"
  | "VITALS"
  | "DOCUMENTS"
  | "FOLLOW_UPS"
  | "CONSULTATIONS"
  | "RECORDS"
  | "PRESCRIPTIONS"
  | "APPOINTMENTS";

function DoctorPatientsInner() {
  const searchParams = useSearchParams();
  const initialPatientId = searchParams.get("patientId") ?? "";
  const { pushToast } = useToast();

  const [patients, setPatients] = useState<DoctorPatientSummary[]>([]);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(initialPatientId);
  const [workspace, setWorkspace] = useState<DoctorPatientWorkspace | null>(null);
  const [timeline, setTimeline] = useState<PatientMedicalTimelineResponse | null>(null);
  const [activeTab, setActiveTab] = useState<PatientWorkspaceTab>("TIMELINE");
  const [tlCategory, setTlCategory] = useState("");
  const [tlDateFrom, setTlDateFrom] = useState("");
  const [tlDateTo, setTlDateTo] = useState("");

  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<MedicalRecordVersionItem[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadDirectory = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await fetchDoctorPatients(search);
      setPatients(list);
      if (!selectedId && list.length > 0) {
        setSelectedId(list[0].user_id);
      }
    } catch (err) {
      pushToast({
        title: "Failed to load patient directory",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoadingList(false);
    }
  }, [search, selectedId, pushToast]);

  const loadPatientContext = useCallback(async () => {
    if (!selectedId) {
      setWorkspace(null);
      setTimeline(null);
      return;
    }
    setLoadingWorkspace(true);
    try {
      const [ws, tl] = await Promise.all([
        fetchDoctorPatientWorkspace(selectedId),
        fetchDoctorPatientTimeline(selectedId, {
          category: tlCategory,
          date_from: tlDateFrom || undefined,
          date_to: tlDateTo || undefined,
        }),
      ]);
      setWorkspace(ws);
      setTimeline(tl);
    } catch (err) {
      setWorkspace(null);
      setTimeline(null);
      pushToast({
        title: "Patient workspace access denied",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoadingWorkspace(false);
    }
  }, [selectedId, tlCategory, tlDateFrom, tlDateTo, pushToast]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    void loadPatientContext();
  }, [loadPatientContext]);

  const handleViewVersions = async (recordId: string) => {
    setVersionsOpen(true);
    setLoadingVersions(true);
    try {
      const v = await fetchDoctorRecordVersions(recordId);
      setVersions(v);
    } catch (err) {
      pushToast({
        title: "Failed to load record versions",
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
        <h1 className="text-page-title">Authorized Patient Medical Workspace</h1>
        <p className="text-sm text-ink-secondary">
          Inspect longitudinal care timelines, recorded vital signs, encrypted clinical
          documents, and structured follow-ups for authorized patients.
        </p>
      </div>

      <Alert
        variant="medical"
        title="Patient Care Scope Protection"
        description="Every query is verified against your scheduled appointments, consultations, or assigned camp roster."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <GlassCard className="space-y-4 p-4 lg:col-span-4">
          <Input
            label="Search Authorized Patients"
            placeholder="Name, code, or city..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          {loadingList ? (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          ) : patients.length === 0 ? (
            <EmptyState
              icon={<UserCheck className="h-5 w-5" />}
              title="No Authorized Patients"
              description="Patients appear here when assigned to your camps or booked with you."
            />
          ) : (
            <div className="max-h-[600px] space-y-2 overflow-y-auto pr-1">
              {patients.map((p) => (
                <button
                  key={p.user_id}
                  type="button"
                  onClick={() => setSelectedId(p.user_id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${
                    p.user_id === selectedId
                      ? "border-neon-cyan/50 bg-neon-cyan/10"
                      : "border-white/10 bg-deep-navy/60 hover:border-white/25"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-ink-primary">{p.full_name}</span>
                    <Badge tone="cyan" label={p.patient_code} />
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {p.total_consultations} consult(s) · {p.total_appointments} appt(s)
                  </p>
                </button>
              ))}
            </div>
          )}
        </GlassCard>

        <div className="space-y-4 lg:col-span-8">
          {loadingWorkspace ? (
            <GlassCard className="flex justify-center py-12">
              <Spinner size="lg" />
            </GlassCard>
          ) : !workspace ? (
            <GlassCard className="p-8">
              <EmptyState
                icon={<Stethoscope className="h-5 w-5" />}
                title="Select an Authorized Patient"
                description="Pick a patient from the directory to open their longitudinal clinical record."
              />
            </GlassCard>
          ) : (
            <>
              <GlassCard className="space-y-4 p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-xl font-bold text-ink-primary">
                        {workspace.full_name}
                      </h2>
                      <Badge tone="cyan" label={workspace.patient_code} />
                      {workspace.blood_group && (
                        <Badge tone="emerald" label={workspace.blood_group} />
                      )}
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">
                      {workspace.email} · {workspace.phone ?? "No phone"} ·{" "}
                      {workspace.city ?? "Location unset"}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/dashboard/doctor/consultations?patientId=${workspace.user_id}`}
                    >
                      <Button size="sm" variant="primary">
                        Start Consultation
                      </Button>
                    </Link>
                    <Link
                      href={`/dashboard/doctor/prescriptions?patientId=${workspace.user_id}`}
                    >
                      <Button size="sm" variant="secondary">
                        Issue Rx
                      </Button>
                    </Link>
                  </div>
                </div>

                <Tabs
                  layoutGroupId="doctor-patient-tabs"
                  activeId={activeTab}
                  onChange={(id) => setActiveTab(id as PatientWorkspaceTab)}
                  ariaLabel="Patient clinical record tabs"
                  tabs={[
                    { id: "TIMELINE", label: "Health Timeline" },
                    { id: "VITALS", label: "Vital Signs" },
                    { id: "DOCUMENTS", label: "Documents" },
                    { id: "FOLLOW_UPS", label: "Follow-Ups" },
                    {
                      id: "CONSULTATIONS",
                      label: `Consultations (${workspace.consultations.length})`,
                    },
                    {
                      id: "RECORDS",
                      label: `Records (${workspace.medical_records.length})`,
                    },
                    {
                      id: "PRESCRIPTIONS",
                      label: `Rx (${workspace.prescriptions.length})`,
                    },
                  ]}
                />
              </GlassCard>

              {activeTab === "TIMELINE" && (
                <MedicalTimelinePanel
                  timeline={timeline}
                  category={tlCategory}
                  dateFrom={tlDateFrom}
                  dateTo={tlDateTo}
                  onCategoryChange={setTlCategory}
                  onDateFromChange={setTlDateFrom}
                  onDateToChange={setTlDateTo}
                  onViewVersions={handleViewVersions}
                />
              )}

              {activeTab === "VITALS" && (
                <VitalsRecorderPanel
                  vitals={timeline?.vitals_series ?? []}
                  canRecord
                  saving={saving}
                  onRecord={async (input: VitalSignsCreateInput) => {
                    setSaving(true);
                    try {
                      await recordDoctorPatientVitals(workspace.user_id, input);
                      await loadPatientContext();
                      pushToast({ title: "Vital signs logged", tone: "success" });
                    } catch (err) {
                      pushToast({
                        title: "Failed to record vitals",
                        description: extractApiErrorMessage(err),
                        tone: "error",
                      });
                    } finally {
                      setSaving(false);
                    }
                  }}
                />
              )}

              {activeTab === "DOCUMENTS" && (
                <ClinicalDocumentsPanel
                  documents={timeline?.documents ?? []}
                  canUpload
                  uploading={saving}
                  onUpload={async (params: {
                    file: File;
                    title: string;
                    category: ClinicalDocumentCategory;
                    notes?: string;
                  }) => {
                    setSaving(true);
                    try {
                      await uploadDoctorClinicalDocument({
                        patient_user_id: workspace.user_id,
                        ...params,
                      });
                      await loadPatientContext();
                      pushToast({ title: "Document encrypted & saved", tone: "success" });
                    } catch (err) {
                      pushToast({
                        title: "Document upload failed",
                        description: extractApiErrorMessage(err),
                        tone: "error",
                      });
                    } finally {
                      setSaving(false);
                    }
                  }}
                  onDownload={async (doc) => {
                    await downloadDoctorClinicalDocument(doc.id, doc.original_filename);
                  }}
                />
              )}

              {activeTab === "FOLLOW_UPS" && (
                <FollowUpPanel
                  followUps={timeline?.follow_ups ?? []}
                  roleMode="DOCTOR"
                  saving={saving}
                  onCreate={async (fu) => {
                    setSaving(true);
                    try {
                      await createDoctorFollowUp({
                        patient_user_id: workspace.user_id,
                        ...fu,
                      });
                      await loadPatientContext();
                      pushToast({ title: "Follow-up tracked", tone: "success" });
                    } catch (err) {
                      pushToast({
                        title: "Follow-up failed",
                        description: extractApiErrorMessage(err),
                        tone: "error",
                      });
                    } finally {
                      setSaving(false);
                    }
                  }}
                  onSendReminder={async (id) => {
                    await updateDoctorFollowUp(id, { send_reminder: true });
                    await loadPatientContext();
                    pushToast({ title: "Reminder dispatched", tone: "success" });
                  }}
                  onUpdateStatus={async (id, st) => {
                    await updateDoctorFollowUp(id, { status: st });
                    await loadPatientContext();
                  }}
                />
              )}

              {activeTab === "CONSULTATIONS" && (
                <div className="space-y-3">
                  {workspace.consultations.length === 0 ? (
                    <EmptyState
                      icon={<Stethoscope className="h-5 w-5" />}
                      title="No Consultations"
                      description="Start a consultation to capture structured findings."
                    />
                  ) : (
                    workspace.consultations.map((c) => (
                      <GlassCard key={c.id} className="space-y-2 p-5 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-ink-primary">
                            {c.diagnosis ?? c.chief_complaint ?? "Clinical Consultation"}
                          </span>
                          <Badge tone="cyan" label={c.status} />
                        </div>
                        <p className="text-xs text-ink-muted">
                          {new Date(c.consulted_at).toLocaleString()}
                          {c.camp_title ? ` · ${c.camp_title}` : ""}
                        </p>
                        {c.observations && (
                          <p className="text-xs text-ink-secondary">{c.observations}</p>
                        )}
                      </GlassCard>
                    ))
                  )}
                </div>
              )}

              {activeTab === "RECORDS" && (
                <div className="space-y-3">
                  {workspace.medical_records.length === 0 ? (
                    <EmptyState
                      icon={<FileHeart className="h-5 w-5" />}
                      title="No Medical Records"
                      description="No encrypted medical records created yet."
                    />
                  ) : (
                    workspace.medical_records.map((rec) => (
                      <GlassCard key={rec.id} className="space-y-2 p-5 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink-primary">
                            {rec.title}
                          </span>
                          <div className="flex items-center gap-2">
                            <Badge tone="blue" label={rec.record_type} />
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void handleViewVersions(rec.id)}
                            >
                              Versions
                            </Button>
                          </div>
                        </div>
                        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                          <ShieldCheck className="h-3.5 w-3.5 text-clinical-emerald" />
                          Recorded {new Date(rec.recorded_at).toLocaleString()}
                        </p>
                        <p className="text-xs text-ink-secondary">{rec.summary}</p>
                      </GlassCard>
                    ))
                  )}
                </div>
              )}

              {activeTab === "PRESCRIPTIONS" && (
                <div className="space-y-3">
                  {workspace.prescriptions.length === 0 ? (
                    <EmptyState
                      icon={<Pill className="h-5 w-5" />}
                      title="No Prescriptions Issued"
                      description="Digital prescriptions issued to this patient appear here."
                    />
                  ) : (
                    workspace.prescriptions.map((rx) => (
                      <GlassCard key={rx.id} className="space-y-2 p-5 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink-primary">
                            {rx.prescription_code}
                          </span>
                          <Badge tone="cyan" label={`${rx.items.length} medication(s)`} />
                        </div>
                        <ul className="space-y-1 text-xs text-ink-secondary">
                          {rx.items.map((item) => (
                            <li key={item.id}>
                              •{" "}
                              <strong className="text-ink-primary">
                                {item.medication_name}
                              </strong>{" "}
                              — {item.dosage}, {item.frequency} ({item.duration_days}d)
                            </li>
                          ))}
                        </ul>
                      </GlassCard>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <RecordVersionsDialog
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        recordTitle="Patient Medical Record"
        versions={versions}
        loading={loadingVersions}
      />
    </div>
  );
}

export default function DoctorPatientsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      }
    >
      <DoctorPatientsInner />
    </Suspense>
  );
}
