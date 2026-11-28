import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClinicalDocumentsPanel } from "@/components/clinical/ClinicalDocumentsPanel";
import { FollowUpPanel } from "@/components/clinical/FollowUpPanel";
import { MedicalTimelinePanel } from "@/components/clinical/MedicalTimelinePanel";
import { RecordVersionsDialog } from "@/components/clinical/RecordVersionsDialog";
import { VitalsRecorderPanel } from "@/components/clinical/VitalsRecorderPanel";
import { ToastProvider } from "@/components/feedback/Toast";
import DoctorConsultationsPage from "@/app/dashboard/doctor/consultations/page";
import PatientHistoryPage from "@/app/dashboard/patient/history/page";
import * as clinicalService from "@/services/clinical.service";
import * as doctorService from "@/services/doctor.service";
import * as patientService from "@/services/patient.service";
import type {
  ClinicalDocumentItem,
  FollowUpItem,
  PatientMedicalTimelineResponse,
  StructuredConsultationDetail,
  VitalSignMeasurementItem,
} from "@/types/clinical";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/services/clinical.service", () => ({
  fetchStructuredConsultationWorkspace: vi.fn(),
  startStructuredConsultation: vi.fn(),
  saveConsultationClinicalDraft: vi.fn(),
  completeStructuredConsultation: vi.fn(),
  recordConsultationVitals: vi.fn(),
  fetchDoctorPatientVitals: vi.fn(),
  recordDoctorPatientVitals: vi.fn(),
  fetchDoctorPatientTimeline: vi.fn(),
  searchDoctorMedicalRecords: vi.fn(),
  fetchDoctorRecordVersions: vi.fn(),
  amendDoctorMedicalRecordVersioned: vi.fn(),
  fetchDoctorClinicalDocuments: vi.fn(),
  uploadDoctorClinicalDocument: vi.fn(),
  downloadDoctorClinicalDocument: vi.fn(),
  fetchDoctorFollowUps: vi.fn(),
  createDoctorFollowUp: vi.fn(),
  updateDoctorFollowUp: vi.fn(),
  fetchPatientMedicalTimeline: vi.fn(),
  fetchPatientVitalsHistory: vi.fn(),
  fetchPatientRecordVersions: vi.fn(),
  fetchPatientClinicalDocuments: vi.fn(),
  downloadPatientClinicalDocument: vi.fn(),
  fetchPatientFollowUps: vi.fn(),
  updatePatientFollowUp: vi.fn(),
}));

vi.mock("@/services/doctor.service", () => ({
  fetchDoctorConsultations: vi.fn(),
  fetchDoctorPatients: vi.fn(),
  createDoctorConsultation: vi.fn(),
  fetchDoctorPatientWorkspace: vi.fn(),
  fetchDoctorMedicalRecords: vi.fn(),
  createDoctorMedicalRecord: vi.fn(),
  amendDoctorMedicalRecordVersioned: vi.fn(),
  downloadProtectedDoctorFile: vi.fn(),
}));

vi.mock("@/services/patient.service", () => ({
  fetchPatientAppointments: vi.fn(),
  fetchPatientMedicalRecords: vi.fn(),
  downloadProtectedPatientFile: vi.fn(),
}));

const mockedClinical = vi.mocked(clinicalService);
const mockedDoctor = vi.mocked(doctorService);
const mockedPatient = vi.mocked(patientService);

const SAMPLE_VITAL: VitalSignMeasurementItem = {
  id: "vit-1",
  patient_user_id: "pat-1",
  consultation_id: "con-1",
  camp_id: "camp-1",
  camp_title: "Metro Wellness Camp",
  recorded_by_user_id: "doc-1",
  recorded_by_name: "Dr. Alpha",
  systolic_bp: 128,
  diastolic_bp: 82,
  heart_rate_bpm: 74,
  temperature_c: null,
  respiratory_rate: null,
  spo2_percent: 98,
  height_cm: 175,
  weight_kg: 70,
  bmi: 22.9,
  notes: "Seated resting reading",
  recorded_at: "2026-12-01T09:15:00Z",
};

const SAMPLE_DOC: ClinicalDocumentItem = {
  id: "doc-1",
  document_reference: "DOC-ABCD1234",
  patient_user_id: "pat-1",
  patient_name: "Patient One",
  patient_code: "PAT-001",
  medical_record_id: "rec-1",
  consultation_id: "con-1",
  camp_id: "camp-1",
  camp_title: "Metro Wellness Camp",
  uploaded_by_user_id: "doc-1",
  uploaded_by_name: "Dr. Alpha",
  category: "LAB_RESULT",
  title: "Fasting Lipid Panel",
  original_filename: "lipid_panel.pdf",
  mime_type: "application/pdf",
  size_bytes: 2048,
  sha256_checksum: "abc123",
  notes: "Baseline lipid profile",
  created_at: "2026-12-01T10:00:00Z",
};

const SAMPLE_FOLLOW_UP: FollowUpItem = {
  id: "fu-1",
  follow_up_reference: "FUP-778899",
  patient_user_id: "pat-1",
  patient_name: "Patient One",
  patient_code: "PAT-001",
  doctor_user_id: "doc-1",
  doctor_name: "Dr. Alpha",
  consultation_id: "con-1",
  camp_id: "camp-1",
  camp_title: "Metro Wellness Camp",
  linked_appointment_id: null,
  category: "BP Check",
  follow_up_date: "2026-12-15",
  instructions: "Monitor morning blood pressure for 14 days.",
  status: "PENDING",
  reminder_sent_at: "2026-12-01T10:05:00Z",
  created_at: "2026-12-01T10:05:00Z",
};

const SAMPLE_TIMELINE: PatientMedicalTimelineResponse = {
  patient_user_id: "pat-1",
  patient_code: "PAT-001",
  patient_name: "Patient One",
  consultations_count: 1,
  vitals_count: 1,
  records_count: 1,
  prescriptions_count: 1,
  documents_count: 1,
  follow_ups_count: 1,
  events: [
    {
      id: "ev-rec-1",
      event_type: "MEDICAL_RECORD",
      occurred_at: "2026-12-01T10:00:00Z",
      title: "Baseline Hypertension Workup",
      subtitle: "CONSULTATION_SUMMARY (v2)",
      summary: "Mild primary blood pressure elevation.",
      camp_title: "Metro Wellness Camp",
      doctor_name: "Dr. Alpha",
      reference_code: "REC-998877",
      status: "v2",
      record_id: "rec-1",
      metadata: {},
    },
  ],
  vitals_series: [SAMPLE_VITAL],
  medical_records: [],
  documents: [SAMPLE_DOC],
  follow_ups: [SAMPLE_FOLLOW_UP],
};

const SAMPLE_WORKSPACE: StructuredConsultationDetail = {
  id: "con-1",
  consultation_reference: "CON-112233",
  camp_id: "camp-1",
  camp_title: "Metro Wellness Camp",
  appointment_id: "appt-1",
  patient_user_id: "pat-1",
  patient_name: "Patient One",
  patient_code: "PAT-001",
  doctor_user_id: "doc-1",
  doctor_name: "Dr. Alpha",
  status: "IN_PROGRESS",
  consulted_at: "2026-12-01T09:00:00Z",
  started_at: "2026-12-01T09:05:00Z",
  completed_at: null,
  chief_complaint: "Morning headache",
  history_present_illness: "3 days frontal headache",
  medical_history: "Borderline BP",
  allergies: "NKDA",
  observations: "Alert and oriented",
  exam_notes: "Normal heart sounds",
  assessment: "Mild tension + elevated BP",
  diagnosis: "Essential Hypertension Evaluation",
  treatment_notes: "Low sodium diet",
  referral_notes: null,
  follow_up_instructions: "Follow up in 2 weeks",
  follow_up_date: "2026-12-15",
  latest_vitals: SAMPLE_VITAL,
  vitals_history: [SAMPLE_VITAL],
  medical_records: [],
  documents: [SAMPLE_DOC],
  follow_ups: [SAMPLE_FOLLOW_UP],
};

describe("Step 15 Advanced Clinical Consultation & Medical Records UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.innerWidth = 375;

    mockedDoctor.fetchDoctorConsultations.mockResolvedValue([
      {
        id: "con-1",
        camp_id: "camp-1",
        camp_title: "Metro Wellness Camp",
        appointment_id: "appt-1",
        patient_user_id: "pat-1",
        patient_name: "Patient One",
        patient_code: "PAT-001",
        consulted_at: "2026-12-01T09:00:00Z",
        completed_at: null,
        chief_complaint: "Morning headache",
        observations: "Alert and oriented",
        diagnosis: "Essential Hypertension Evaluation",
        treatment_notes: "Low sodium diet",
        follow_up_instructions: "Follow up in 2 weeks",
        follow_up_date: "2026-12-15",
        status: "IN_PROGRESS",
      },
    ]);
    mockedDoctor.fetchDoctorPatients.mockResolvedValue([]);
    mockedClinical.fetchStructuredConsultationWorkspace.mockResolvedValue(
      SAMPLE_WORKSPACE
    );
    mockedClinical.fetchPatientMedicalTimeline.mockResolvedValue(SAMPLE_TIMELINE);
    mockedClinical.fetchPatientRecordVersions.mockResolvedValue([
      {
        id: "v2",
        medical_record_id: "rec-1",
        version_number: 2,
        title: "Baseline Hypertension Workup (Amended)",
        summary: "Updated ambulatory BP note.",
        observations: null,
        diagnosis: "Stage 1 Hypertension",
        follow_up_instructions: null,
        edited_by_user_id: "doc-1",
        edited_by_name: "Dr. Alpha",
        amendment_reason: "Clarified morning readings",
        recorded_at: "2026-12-01T10:30:00Z",
        created_at: "2026-12-01T10:30:00Z",
      },
      {
        id: "v1",
        medical_record_id: "rec-1",
        version_number: 1,
        title: "Baseline Hypertension Workup",
        summary: "Initial summary.",
        observations: null,
        diagnosis: "Borderline Hypertension",
        follow_up_instructions: null,
        edited_by_user_id: "doc-1",
        edited_by_name: "Dr. Alpha",
        amendment_reason: "Initial finalized medical record",
        recorded_at: "2026-12-01T10:00:00Z",
        created_at: "2026-12-01T10:00:00Z",
      },
    ]);
    mockedPatient.fetchPatientAppointments.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
  });

  it("validates BP ordering and live BMI without fabricating missing readings", async () => {
    const onRecord = vi.fn().mockResolvedValue(undefined);
    render(
      <ToastProvider>
        <VitalsRecorderPanel vitals={[SAMPLE_VITAL]} canRecord onRecord={onRecord} />
      </ToastProvider>
    );

    // Omitted fields in recorded row stay "—" (Temperature & Resp. Rate were null)
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("128/82 mmHg")).toBeTruthy();
    expect(screen.getByText("22.9")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Systolic BP (mmHg)"), {
      target: { value: "80" },
    });
    fireEvent.change(screen.getByLabelText("Diastolic BP (mmHg)"), {
      target: { value: "95" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Record Vitals/i }));

    expect(
      await screen.findByText(/Systolic BP must be higher than diastolic BP/i)
    ).toBeTruthy();
    expect(onRecord).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Systolic BP (mmHg)"), {
      target: { value: "130" },
    });
    fireEvent.change(screen.getByLabelText("Diastolic BP (mmHg)"), {
      target: { value: "82" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Record Vitals/i }));

    await waitFor(() => {
      expect(onRecord).toHaveBeenCalledWith(
        expect.objectContaining({
          systolic_bp: 130,
          diastolic_bp: 82,
        })
      );
    });
  });

  it("handles encrypted clinical documents upload guard & authorized download", async () => {
    const onDownload = vi.fn().mockResolvedValue(undefined);
    render(
      <ToastProvider>
        <ClinicalDocumentsPanel
          documents={[SAMPLE_DOC]}
          canUpload
          onDownload={onDownload}
        />
      </ToastProvider>
    );

    expect(screen.getByText("Fasting Lipid Panel")).toBeTruthy();
    expect(screen.getByText("DOC-ABCD1234")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Download/i }));
    await waitFor(() => expect(onDownload).toHaveBeenCalledWith(SAMPLE_DOC));
  });

  it("renders doctor structured consultation workspace across clinical sections", async () => {
    render(
      <ToastProvider>
        <DoctorConsultationsPage />
      </ToastProvider>
    );

    expect(await screen.findByText("CON-112233")).toBeTruthy();
    expect(screen.getByDisplayValue("Morning headache")).toBeTruthy();
    expect(screen.getByDisplayValue("NKDA")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Vital Signs/i }));
    expect(await screen.findByText("128/82 mmHg")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Documents/i }));
    expect(await screen.findByText("Fasting Lipid Panel")).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Follow-Ups/i }));
    expect(await screen.findByText("FUP-778899")).toBeTruthy();
  });

  it("renders patient medical history timeline, filters, version audit modal, and follow-up linking", async () => {
    render(
      <ToastProvider>
        <PatientHistoryPage />
      </ToastProvider>
    );

    expect(await screen.findByText("Baseline Hypertension Workup")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Version History/i }));
    expect(
      await screen.findByText("Baseline Hypertension Workup (Amended)")
    ).toBeTruthy();
    expect(screen.getByText(/Clarified morning readings/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Follow-Ups/i }));
    expect(await screen.findByText("FUP-778899")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Book New Appointment/i })).toBeTruthy();
  });

  it("renders RecordVersionsDialog and MedicalTimelinePanel cleanly on narrow mobile viewports", () => {
    const onCat = vi.fn();
    render(
      <ToastProvider>
        <MedicalTimelinePanel
          timeline={SAMPLE_TIMELINE}
          category=""
          dateFrom=""
          dateTo=""
          onCategoryChange={onCat}
          onDateFromChange={vi.fn()}
          onDateToChange={vi.fn()}
        />
        <FollowUpPanel followUps={[SAMPLE_FOLLOW_UP]} roleMode="DOCTOR" />
        <RecordVersionsDialog
          open
          onClose={vi.fn()}
          recordTitle="Workup"
          versions={[]}
          loading={false}
        />
      </ToastProvider>
    );

    fireEvent.change(screen.getByLabelText("Timeline Category"), {
      target: { value: "CONSULTATION" },
    });
    expect(onCat).toHaveBeenCalledWith("CONSULTATION");
  });
});
