"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Eye, FileHeart, History, ShieldCheck } from "lucide-react";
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
import { Input } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  downloadPatientClinicalDocument,
  fetchPatientClinicalDocuments,
  fetchPatientRecordVersions,
} from "@/services/clinical.service";
import {
  downloadProtectedPatientFile,
  fetchPatientMedicalRecords,
} from "@/services/patient.service";
import type { ClinicalDocumentItem, MedicalRecordVersionItem } from "@/types/clinical";
import type { PatientMedicalRecordItem } from "@/types/patient";

export default function PatientRecordsPage() {
  const { pushToast } = useToast();
  const [tab, setTab] = useState<"RECORDS" | "DOCUMENTS">("RECORDS");
  const [records, setRecords] = useState<PatientMedicalRecordItem[]>([]);
  const [documents, setDocuments] = useState<ClinicalDocumentItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailRecord, setDetailRecord] = useState<PatientMedicalRecordItem | null>(null);

  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versionsTitle, setVersionsTitle] = useState("");
  const [versions, setVersions] = useState<MedicalRecordVersionItem[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [recData, docData] = await Promise.all([
        fetchPatientMedicalRecords(search),
        fetchPatientClinicalDocuments(),
      ]);
      setRecords(recData);
      setDocuments(docData);
    } catch (err) {
      pushToast({
        title: "Failed to load medical records",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [search, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleOpenVersions = async (rec: PatientMedicalRecordItem) => {
    setVersionsTitle(rec.title);
    setVersionsOpen(true);
    setLoadingVersions(true);
    try {
      const v = await fetchPatientRecordVersions(rec.id);
      setVersions(v);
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

  const handleDownload = async (rec: PatientMedicalRecordItem) => {
    try {
      await downloadProtectedPatientFile(
        `/patient/medical-records/${rec.id}/download`,
        rec.document_name || `medical-record-${rec.id.slice(0, 8)}.txt`
      );
      pushToast({ title: "Medical record summary downloaded", tone: "success" });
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
      <div>
        <h1 className="text-page-title">Personal Medical Records & Documents</h1>
        <p className="text-sm text-ink-secondary">
          Encrypted clinical observations, versioned consultation summaries, and
          downloadable medical attachments restricted strictly to your account.
        </p>
      </div>

      <Alert
        variant="medical"
        title="Protected Patient-Only Access"
        description="Clinical notes and files are AES-256-GCM encrypted. Any corrections authored by your physician preserve the complete version history."
      />

      <Tabs
        layoutGroupId="patient-records-tabs"
        activeId={tab}
        onChange={(id) => setTab(id as "RECORDS" | "DOCUMENTS")}
        ariaLabel="Patient medical archive views"
        tabs={[
          { id: "RECORDS", label: `Clinical Records (${records.length})` },
          { id: "DOCUMENTS", label: `Encrypted Attachments (${documents.length})` },
        ]}
      />

      {tab === "RECORDS" && (
        <>
          <GlassCard className="p-4">
            <Input
              label="Search medical records"
              placeholder="Search by title, camp, or summary..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </GlassCard>

          {loading ? (
            <div className="flex justify-center py-12">
              <Spinner size="lg" />
            </div>
          ) : records.length === 0 ? (
            <EmptyState
              icon={<FileHeart className="h-5 w-5" />}
              title="No Medical Records Recorded Yet"
              description="Clinical summaries authored after your attended camp consultations will appear here."
            />
          ) : (
            <div className="space-y-4">
              {records.map((rec) => (
                <GlassCard key={rec.id} className="space-y-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge label={rec.record_type} tone="cyan" />
                        <span className="font-mono text-xs text-ink-muted">
                          {new Date(rec.recorded_at).toLocaleDateString()}
                        </span>
                      </div>
                      <h2 className="mt-2 font-display text-lg font-semibold text-ink-primary">
                        {rec.title}
                      </h2>
                      <p className="text-xs text-ink-secondary">
                        Doctor: {rec.doctor_name ?? "Attending Physician"} ·{" "}
                        {rec.camp_title ?? "Community Camp"}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        leftIcon={<History className="h-3.5 w-3.5" />}
                        onClick={() => void handleOpenVersions(rec)}
                      >
                        Versions
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        leftIcon={<Eye className="h-3.5 w-3.5" />}
                        onClick={() => setDetailRecord(rec)}
                      >
                        View Details
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<Download className="h-3.5 w-3.5" />}
                        onClick={() => void handleDownload(rec)}
                      >
                        Download
                      </Button>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed text-ink-primary">
                    {rec.summary}
                  </p>
                </GlassCard>
              ))}
            </div>
          )}
        </>
      )}

      {tab === "DOCUMENTS" && (
        <ClinicalDocumentsPanel
          documents={documents}
          canUpload={false}
          onDownload={async (doc) => {
            await downloadPatientClinicalDocument(doc.id, doc.original_filename);
            pushToast({
              title: "Encrypted file decrypted & downloaded",
              tone: "success",
            });
          }}
        />
      )}

      <Dialog
        open={Boolean(detailRecord)}
        onClose={() => setDetailRecord(null)}
        title={detailRecord?.title ?? "Clinical Record"}
        description={`${detailRecord?.doctor_name ?? "Physician"} · ${
          detailRecord ? new Date(detailRecord.recorded_at).toLocaleString() : ""
        }`}
        footer={
          detailRecord ? (
            <Button
              variant="primary"
              leftIcon={<Download className="h-4 w-4" />}
              onClick={() => void handleDownload(detailRecord)}
            >
              Download Summary
            </Button>
          ) : null
        }
      >
        {detailRecord && (
          <div className="space-y-4 text-sm">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-neon-cyan">
                Clinical Summary
              </p>
              <p className="mt-1 leading-relaxed text-ink-primary">
                {detailRecord.summary}
              </p>
            </div>
            {detailRecord.observations && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  Observations
                </p>
                <p className="mt-1 text-ink-secondary">{detailRecord.observations}</p>
              </div>
            )}
            {detailRecord.diagnosis && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  Recorded Diagnosis
                </p>
                <p className="mt-1 font-medium text-ink-primary">
                  {detailRecord.diagnosis}
                </p>
              </div>
            )}
            {detailRecord.follow_up_instructions && (
              <div className="rounded-xl border border-neon-cyan/20 bg-obsidian/70 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-neon-cyan">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Follow-Up Instructions
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {detailRecord.follow_up_instructions}
                </p>
              </div>
            )}
          </div>
        )}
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
