"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import {
  Download,
  Edit3,
  Eye,
  FileHeart,
  History,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { ClinicalDocumentsPanel } from "@/components/clinical/ClinicalDocumentsPanel";
import { RecordVersionsDialog } from "@/components/clinical/RecordVersionsDialog";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Dialog } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  amendDoctorMedicalRecordVersioned,
  downloadDoctorClinicalDocument,
  fetchDoctorClinicalDocuments,
  fetchDoctorRecordVersions,
  searchDoctorMedicalRecords,
  uploadDoctorClinicalDocument,
} from "@/services/clinical.service";
import {
  createDoctorMedicalRecord,
  downloadProtectedDoctorFile,
  fetchDoctorConsultations,
  fetchDoctorPatients,
} from "@/services/doctor.service";
import type {
  ClinicalDocumentCategory,
  ClinicalDocumentItem,
  MedicalRecordVersionedItem,
  MedicalRecordVersionItem,
} from "@/types/clinical";
import type { DoctorConsultationItem, DoctorPatientSummary } from "@/types/doctor";

const RECORD_TYPE_OPTIONS = [
  { value: "", label: "All Types" },
  { value: "CONSULTATION_SUMMARY", label: "Consultation Summary" },
  { value: "DIAGNOSIS_NOTE", label: "Diagnostic Evaluation" },
  { value: "SCREENING_REPORT", label: "Camp Screening Report" },
  { value: "FOLLOW_UP_PLAN", label: "Follow-Up Plan" },
];

function DoctorRecordsInner() {
  const searchParams = useSearchParams();
  const initialPatientId = searchParams.get("patientId") ?? "";
  const { pushToast } = useToast();

  const [tab, setTab] = useState<"RECORDS" | "DOCUMENTS">("RECORDS");
  const [records, setRecords] = useState<MedicalRecordVersionedItem[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [documents, setDocuments] = useState<ClinicalDocumentItem[]>([]);
  const [patients, setPatients] = useState<DoctorPatientSummary[]>([]);
  const [consultations, setConsultations] = useState<DoctorConsultationItem[]>([]);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [detailRec, setDetailRec] = useState<MedicalRecordVersionedItem | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versionsTitle, setVersionsTitle] = useState("");
  const [versions, setVersions] = useState<MedicalRecordVersionItem[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  // Create Record Modal
  const [createOpen, setCreateOpen] = useState(Boolean(initialPatientId));
  const [patientId, setPatientId] = useState(initialPatientId);
  const [consultationId, setConsultationId] = useState("");
  const [recordType, setRecordType] = useState("CONSULTATION_SUMMARY");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [observations, setObservations] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [followUp, setFollowUp] = useState("");

  // Versioned Amendment modal
  const [amendRec, setAmendRec] = useState<MedicalRecordVersionedItem | null>(null);
  const [amendTitle, setAmendTitle] = useState("");
  const [amendSummary, setAmendSummary] = useState("");
  const [amendReason, setAmendReason] = useState("");

  const [uploadPatientId, setUploadPatientId] = useState(initialPatientId);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [searchRes, patList, consultList, docList] = await Promise.all([
        searchDoctorMedicalRecords({
          query: search,
          record_type: typeFilter,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
          page,
          page_size: 10,
        }),
        fetchDoctorPatients(),
        fetchDoctorConsultations(),
        fetchDoctorClinicalDocuments(),
      ]);
      setRecords(searchRes.items);
      setTotalRecords(searchRes.total);
      setTotalPages(searchRes.total_pages);
      setPatients(patList);
      setConsultations(consultList);
      setDocuments(docList);
      if (!uploadPatientId && patList.length > 0) {
        setUploadPatientId(patList[0].user_id);
      }
    } catch (err) {
      pushToast({
        title: "Failed to load clinical archive",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, dateFrom, dateTo, page, uploadPatientId, pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openVersions = async (rec: MedicalRecordVersionedItem) => {
    setVersionsTitle(rec.title);
    setVersionsOpen(true);
    setLoadingVersions(true);
    try {
      const list = await fetchDoctorRecordVersions(rec.id);
      setVersions(list);
    } catch (err) {
      pushToast({
        title: "Cannot load version history",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoadingVersions(false);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!patientId || title.trim().length < 2 || summary.trim().length < 3) return;
    setSaving(true);
    try {
      await createDoctorMedicalRecord({
        patient_user_id: patientId,
        consultation_id: consultationId || null,
        record_type: recordType,
        title: title.trim(),
        summary: summary.trim(),
        observations: observations.trim() || undefined,
        diagnosis: diagnosis.trim() || undefined,
        follow_up_instructions: followUp.trim() || undefined,
      });
      setCreateOpen(false);
      setTitle("");
      setSummary("");
      setObservations("");
      setDiagnosis("");
      setFollowUp("");
      await loadAll();
      pushToast({ title: "Encrypted medical record (v1) created", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Could not save medical record",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAmend = async () => {
    if (!amendRec || amendReason.trim().length < 3) {
      pushToast({
        title: "Amendment reason required",
        description: "Provide an explicit reason (at least 3 characters).",
        tone: "warning",
      });
      return;
    }
    setSaving(true);
    try {
      await amendDoctorMedicalRecordVersioned(amendRec.id, {
        title: amendTitle.trim() || undefined,
        summary: amendSummary.trim() || undefined,
        amendment_reason: amendReason.trim(),
      });
      setAmendRec(null);
      setAmendReason("");
      await loadAll();
      pushToast({ title: "New immutable record version recorded", tone: "success" });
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

  const handleUploadDoc = async (params: {
    file: File;
    title: string;
    category: ClinicalDocumentCategory;
    notes?: string;
  }) => {
    if (!uploadPatientId) {
      pushToast({ title: "Select a patient for upload", tone: "warning" });
      return;
    }
    setSaving(true);
    try {
      await uploadDoctorClinicalDocument({
        patient_user_id: uploadPatientId,
        ...params,
      });
      await loadAll();
      pushToast({ title: "Encrypted document archived", tone: "success" });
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

  const patientConsults = consultations.filter(
    (c) => !patientId || c.patient_user_id === patientId
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-page-title">Medical Records & Encrypted Documents</h1>
          <p className="text-sm text-ink-secondary">
            Search clinical archives, inspect immutable version snapshots, and manage
            encrypted binary lab & diagnostic files.
          </p>
        </div>

        <Button
          size="sm"
          variant="primary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => setCreateOpen(true)}
        >
          Create Medical Record
        </Button>
      </div>

      <Alert
        variant="medical"
        title="Controlled Versioning & Binary Encryption"
        description="Finalized records never silently overwrite prior findings. Amendments create numbered versions with logged reasons, and files are stored AES-256-GCM encrypted."
      />

      <Tabs
        layoutGroupId="doctor-records-tabs"
        activeId={tab}
        onChange={(id) => setTab(id as "RECORDS" | "DOCUMENTS")}
        ariaLabel="Doctor clinical archive sections"
        tabs={[
          { id: "RECORDS", label: `Medical Records (${totalRecords})` },
          { id: "DOCUMENTS", label: `Encrypted Documents (${documents.length})` },
        ]}
      />

      {tab === "RECORDS" && (
        <>
          <GlassCard className="grid gap-3 p-4 md:grid-cols-4">
            <Input
              label="Search Records"
              placeholder="Title, diagnosis, patient, or REC code..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <Select
              label="Category"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              options={RECORD_TYPE_OPTIONS}
            />
            <Input
              label="From Date"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
            />
            <Input
              label="To Date"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
            />
          </GlassCard>

          {loading ? (
            <div className="flex justify-center py-12">
              <Spinner size="lg" />
            </div>
          ) : records.length === 0 ? (
            <EmptyState
              icon={<FileHeart className="h-5 w-5" />}
              title="No Medical Records Match Filters"
              description="Adjust your search query or create an encrypted clinical record."
            />
          ) : (
            <div className="space-y-4">
              {records.map((rec) => (
                <GlassCard key={rec.id} className="space-y-3 p-5">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-base font-bold text-ink-primary">
                          {rec.title}
                        </h2>
                        {rec.record_reference && (
                          <Badge tone="neutral" label={rec.record_reference} />
                        )}
                        <Badge tone="cyan" label={`v${rec.version_number}`} />
                        <Badge tone="blue" label={rec.record_type} />
                        <Badge
                          tone="emerald"
                          label={`${rec.patient_name} (${rec.patient_code})`}
                        />
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                        <ShieldCheck className="h-3.5 w-3.5 text-clinical-emerald" />
                        Recorded {new Date(rec.recorded_at).toLocaleString()}
                        {rec.camp_title ? ` · ${rec.camp_title}` : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        leftIcon={<History className="h-4 w-4" />}
                        onClick={() => void openVersions(rec)}
                      >
                        History
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<Eye className="h-4 w-4" />}
                        onClick={() => setDetailRec(rec)}
                      >
                        Inspect
                      </Button>
                      {rec.can_amend && (
                        <Button
                          size="sm"
                          variant="outline"
                          leftIcon={<Edit3 className="h-4 w-4" />}
                          onClick={() => {
                            setAmendRec(rec);
                            setAmendTitle(rec.title);
                            setAmendSummary(rec.summary);
                          }}
                        >
                          Amend
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="primary"
                        leftIcon={<Download className="h-4 w-4" />}
                        onClick={() =>
                          void downloadProtectedDoctorFile(
                            `/doctor/medical-records/${rec.id}/download`,
                            rec.document_name ||
                              `clinical-record-${rec.id.slice(0, 8)}.txt`
                          )
                        }
                      >
                        Download
                      </Button>
                    </div>
                  </div>
                  <p className="text-sm text-ink-secondary">{rec.summary}</p>
                </GlassCard>
              ))}

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs text-ink-secondary">
                  <span>
                    Page {page} of {totalPages} ({totalRecords} total)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {tab === "DOCUMENTS" && (
        <div className="space-y-4">
          <GlassCard className="p-4">
            <Select
              label="Target Authorized Patient for Upload"
              options={patients.map((p) => ({
                value: p.user_id,
                label: `${p.full_name} (${p.patient_code})`,
              }))}
              value={uploadPatientId}
              onChange={(e) => setUploadPatientId(e.target.value)}
            />
          </GlassCard>
          <ClinicalDocumentsPanel
            documents={documents}
            canUpload
            uploading={saving}
            onUpload={handleUploadDoc}
            onDownload={async (doc) => {
              await downloadDoctorClinicalDocument(doc.id, doc.original_filename);
            }}
          />
        </div>
      )}

      {/* Inspect Modal */}
      <Dialog
        open={Boolean(detailRec)}
        onClose={() => setDetailRec(null)}
        title={detailRec?.title ?? "Clinical Record"}
        description={
          detailRec
            ? `${detailRec.patient_name} (${detailRec.patient_code}) · ${detailRec.record_type}`
            : undefined
        }
        className="max-w-2xl"
      >
        {detailRec && (
          <div className="space-y-3 text-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-neon-cyan">
                Clinical Summary (v{detailRec.version_number})
              </p>
              <p className="mt-1 text-ink-primary">{detailRec.summary}</p>
            </div>
            {detailRec.observations && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Observations
                </p>
                <p className="mt-1 text-ink-secondary">{detailRec.observations}</p>
              </div>
            )}
            {detailRec.diagnosis && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Diagnosis
                </p>
                <p className="mt-1 text-ink-secondary">{detailRec.diagnosis}</p>
              </div>
            )}
            {detailRec.follow_up_instructions && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Follow-Up Instructions
                </p>
                <p className="mt-1 text-ink-secondary">
                  {detailRec.follow_up_instructions}
                </p>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* Create Record Modal */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Encrypted Medical Record"
        description="Author an encrypted v1 clinical record for an authorized patient."
        className="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Select
              label="Authorized Patient"
              required
              placeholder="Choose patient..."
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
              label="Record Type"
              options={RECORD_TYPE_OPTIONS.filter((o) => o.value !== "")}
              value={recordType}
              onChange={(e) => setRecordType(e.target.value)}
            />
          </div>
          <Select
            label="Link Consultation (Optional)"
            placeholder="Standalone"
            options={patientConsults.map((c) => ({
              value: c.id,
              label: `${c.diagnosis || c.chief_complaint || "Consultation"} (${new Date(c.consulted_at).toLocaleDateString()})`,
            }))}
            value={consultationId}
            onChange={(e) => setConsultationId(e.target.value)}
          />
          <Input
            label="Title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Textarea
            label="Summary"
            rows={3}
            required
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Textarea
              label="Observations (Optional)"
              rows={2}
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
            />
            <Textarea
              label="Diagnosis (Optional)"
              rows={2}
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
            />
          </div>
          <Input
            label="Follow-Up Guidance (Optional)"
            value={followUp}
            onChange={(e) => setFollowUp(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save Encrypted Record
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Amend Record Modal */}
      <Dialog
        open={Boolean(amendRec)}
        onClose={() => setAmendRec(null)}
        title="Create Versioned Clinical Amendment"
        description="Preserves prior version snapshots in full while appending a new attributed version."
      >
        <div className="space-y-4">
          <Input
            label="Updated Title"
            value={amendTitle}
            onChange={(e) => setAmendTitle(e.target.value)}
          />
          <Textarea
            label="Updated Clinical Summary"
            rows={3}
            value={amendSummary}
            onChange={(e) => setAmendSummary(e.target.value)}
          />
          <Input
            label="Mandatory Amendment Audit Reason"
            required
            placeholder="Reason for clinical clarification or correction"
            value={amendReason}
            onChange={(e) => setAmendReason(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setAmendRec(null)}>
              Cancel
            </Button>
            <Button loading={saving} onClick={() => void handleAmend()}>
              Commit New Version
            </Button>
          </div>
        </div>
      </Dialog>

      <RecordVersionsDialog
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        recordTitle={versionsTitle}
        versions={versions}
        loading={loadingVersions}
      />
    </div>
  );
}

export default function DoctorRecordsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      }
    >
      <DoctorRecordsInner />
    </Suspense>
  );
}
