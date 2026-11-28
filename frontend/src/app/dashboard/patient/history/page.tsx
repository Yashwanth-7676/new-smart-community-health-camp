"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClinicalDocumentsPanel } from "@/components/clinical/ClinicalDocumentsPanel";
import { FollowUpPanel } from "@/components/clinical/FollowUpPanel";
import { MedicalTimelinePanel } from "@/components/clinical/MedicalTimelinePanel";
import { RecordVersionsDialog } from "@/components/clinical/RecordVersionsDialog";
import { VitalsRecorderPanel } from "@/components/clinical/VitalsRecorderPanel";
import { Alert } from "@/components/feedback/Alert";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  downloadPatientClinicalDocument,
  fetchPatientMedicalTimeline,
  fetchPatientRecordVersions,
  updatePatientFollowUp,
} from "@/services/clinical.service";
import { fetchPatientAppointments } from "@/services/patient.service";
import type {
  MedicalRecordVersionItem,
  PatientMedicalTimelineResponse,
} from "@/types/clinical";
import type { PatientAppointmentItem } from "@/types/patient";

type HistoryTab = "TIMELINE" | "VITALS" | "DOCUMENTS" | "FOLLOW_UPS";

export default function PatientHistoryPage() {
  const { pushToast } = useToast();
  const [tab, setTab] = useState<HistoryTab>("TIMELINE");
  const [timeline, setTimeline] = useState<PatientMedicalTimelineResponse | null>(null);
  const [appointments, setAppointments] = useState<PatientAppointmentItem[]>([]);
  const [category, setCategory] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);

  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<MedicalRecordVersionItem[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const [tl, appts] = await Promise.all([
        fetchPatientMedicalTimeline({
          category,
          date_from: dateFrom || undefined,
          date_to: dateTo || undefined,
        }),
        fetchPatientAppointments("UPCOMING"),
      ]);
      setTimeline(tl);
      setAppointments(appts);
    } catch (err) {
      pushToast({
        title: "Failed to load medical history",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [category, dateFrom, dateTo, pushToast]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleViewVersions = async (recordId: string) => {
    setVersionsOpen(true);
    setLoadingVersions(true);
    try {
      const data = await fetchPatientRecordVersions(recordId);
      setVersions(data);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-page-title">Personal Health History & Timeline</h1>
          <p className="text-sm text-ink-secondary">
            Longitudinal medical timeline connecting consultations, vital sign trends,
            medical records, prescriptions, documents, and follow-up guidance.
          </p>
        </div>
        <Link href="/dashboard/patient/camps">
          <Button variant="primary" size="sm">
            Book Health Camp
          </Button>
        </Link>
      </div>

      <Alert
        variant="info"
        title="Patient-Only Clinical Transparency"
        description="Every entry reflects clinician-verified observations recorded during your care. Prior medical record versions remain preserved for safety."
      />

      <Tabs
        layoutGroupId="patient-history-tabs"
        activeId={tab}
        onChange={(id) => setTab(id as HistoryTab)}
        ariaLabel="Health history views"
        tabs={[
          { id: "TIMELINE", label: "Chronological Timeline" },
          { id: "VITALS", label: `Vital Trends (${timeline?.vitals_count ?? 0})` },
          { id: "DOCUMENTS", label: `Documents (${timeline?.documents_count ?? 0})` },
          { id: "FOLLOW_UPS", label: `Follow-Ups (${timeline?.follow_ups_count ?? 0})` },
        ]}
      />

      {tab === "TIMELINE" && (
        <MedicalTimelinePanel
          timeline={timeline}
          loading={loading}
          category={category}
          dateFrom={dateFrom}
          dateTo={dateTo}
          onCategoryChange={setCategory}
          onDateFromChange={setDateFrom}
          onDateToChange={setDateTo}
          onViewVersions={handleViewVersions}
        />
      )}

      {tab === "VITALS" && (
        <VitalsRecorderPanel
          vitals={timeline?.vitals_series ?? []}
          canRecord={false}
          title="Recorded Vital Signs History"
        />
      )}

      {tab === "DOCUMENTS" && (
        <ClinicalDocumentsPanel
          documents={timeline?.documents ?? []}
          canUpload={false}
          onDownload={async (doc) => {
            await downloadPatientClinicalDocument(doc.id, doc.original_filename);
          }}
        />
      )}

      {tab === "FOLLOW_UPS" && (
        <FollowUpPanel
          followUps={timeline?.follow_ups ?? []}
          roleMode="PATIENT"
          patientAppointments={appointments.map((a) => ({
            id: a.id,
            camp_title: a.camp_title,
            slot_start: a.slot_start,
          }))}
          onLinkAppointment={async (fuId, apptId) => {
            await updatePatientFollowUp(fuId, { linked_appointment_id: apptId });
            await loadHistory();
            pushToast({
              title: "Follow-up linked to booked appointment",
              tone: "success",
            });
          }}
          onUpdateStatus={async (fuId, st) => {
            await updatePatientFollowUp(fuId, { status: st });
            await loadHistory();
          }}
        />
      )}

      <RecordVersionsDialog
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        recordTitle="Personal Medical Record"
        versions={versions}
        loading={loadingVersions}
      />
    </div>
  );
}
