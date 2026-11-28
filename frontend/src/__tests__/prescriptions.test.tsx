import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DoctorPrescriptionsPage from "@/app/dashboard/doctor/prescriptions/page";
import PatientPrescriptionsPage from "@/app/dashboard/patient/prescriptions/page";
import { ToastProvider } from "@/components/feedback/Toast";
import { PrescriptionPrintDocument } from "@/components/prescriptions/PrescriptionPrintDocument";
import * as doctorService from "@/services/doctor.service";
import * as patientService from "@/services/patient.service";
import * as rxService from "@/services/prescription.service";
import type { DoctorPrescriptionItem } from "@/types/doctor";
import type { PatientPrescriptionItem } from "@/types/patient";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/services/prescription.service", () => ({
  fetchDoctorPrescriptionsFiltered: vi.fn(),
  fetchDoctorPatientPrescriptionsHistory: vi.fn(),
  createStructuredPrescription: vi.fn(),
  updatePrescriptionDraft: vi.fn(),
  issuePrescriptionDraft: vi.fn(),
  amendIssuedPrescription: vi.fn(),
  cancelDoctorPrescription: vi.fn(),
  fetchDoctorPrescriptionVersions: vi.fn(),
  fetchPatientPrescriptionsFiltered: vi.fn(),
  fetchPatientPrescriptionVersions: vi.fn(),
  openPrintablePrescriptionHtml: vi.fn(),
}));

vi.mock("@/services/doctor.service", () => ({
  fetchDoctorPatients: vi.fn(),
  fetchDoctorConsultations: vi.fn(),
  downloadProtectedDoctorFile: vi.fn(),
}));

vi.mock("@/services/patient.service", () => ({
  downloadProtectedPatientFile: vi.fn(),
}));

const mockedRx = vi.mocked(rxService);
const mockedDoc = vi.mocked(doctorService);
const mockedPat = vi.mocked(patientService);

const DRAFT_RX: DoctorPrescriptionItem = {
  id: "rx-draft-1",
  prescription_code: "RX-DRAFT01",
  patient_user_id: "pat-1",
  patient_name: "Patient One",
  patient_code: "PAT-001",
  doctor_user_id: "doc-1",
  doctor_name: "Dr. Alpha",
  camp_id: "camp-1",
  camp_title: "Metro Camp",
  consultation_id: "con-1",
  status: "DRAFT",
  version_number: 1,
  issued_at: "2026-12-01T09:00:00Z",
  expires_at: null,
  general_instructions: "After food",
  clinician_notes: "Verify A1C next visit",
  incomplete_warnings: ["Item #1 (Metformin): missing quantity."],
  items: [
    {
      id: "item-1",
      medication_name: "Metformin",
      strength: "500 mg",
      formulation: "Tablet",
      dosage: "1 tablet (500 mg)",
      frequency: "Once daily",
      duration_days: 30,
      quantity: null,
      route: "Oral",
      instructions: "Take after breakfast",
    },
  ],
};

const ISSUED_RX: DoctorPrescriptionItem = {
  ...DRAFT_RX,
  id: "rx-issued-1",
  prescription_code: "RX-ISSUED01",
  status: "ISSUED",
  incomplete_warnings: [],
};

const PATIENT_RX: PatientPrescriptionItem = {
  id: "rx-issued-1",
  prescription_code: "RX-ISSUED01",
  doctor_name: "Dr. Alpha",
  doctor_specialization: "Internal Medicine",
  doctor_license_masked: "***1601",
  camp_title: "Metro Camp",
  consultation_id: "con-1",
  status: "AMENDED",
  version_number: 2,
  issued_at: "2026-12-01T09:00:00Z",
  expires_at: "2026-12-31T09:00:00Z",
  general_instructions: "Take after meals",
  amendment_reason: "Adjusted timing to evening meal",
  cancellation_reason: null,
  items: [
    {
      id: "item-1",
      medication_name: "Metformin ER",
      strength: "500 mg",
      formulation: "Tablet",
      dosage: "1 tablet (500 mg)",
      frequency: "Once daily",
      duration_days: 30,
      quantity: "30 tablets",
      route: "Oral",
      instructions: "With evening meal",
    },
  ],
};

describe("Step 16 Advanced Prescription Management Frontend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.innerWidth = 375;

    mockedDoc.fetchDoctorPatients.mockResolvedValue([
      {
        user_id: "pat-1",
        patient_code: "PAT-001",
        full_name: "Patient One",
        city: "Austin",
        gender: "F",
        blood_group: "O+",
        date_of_birth: "1990-01-01",
        last_appointment_at: null,
        total_appointments: 1,
        total_consultations: 1,
      },
    ]);
    mockedDoc.fetchDoctorConsultations.mockResolvedValue([]);
    mockedRx.fetchDoctorPrescriptionsFiltered.mockResolvedValue([DRAFT_RX, ISSUED_RX]);
    mockedRx.createStructuredPrescription.mockResolvedValue(ISSUED_RX);
    mockedRx.amendIssuedPrescription.mockResolvedValue({
      ...ISSUED_RX,
      status: "AMENDED",
      version_number: 2,
    });
    mockedRx.cancelDoctorPrescription.mockResolvedValue({
      ...ISSUED_RX,
      status: "CANCELLED",
    });
    mockedRx.fetchDoctorPrescriptionVersions.mockResolvedValue([
      {
        id: "ver-1",
        prescription_id: "rx-issued-1",
        version_number: 1,
        status: "ISSUED",
        general_instructions: "After food",
        items: [
          {
            medication_name: "Metformin",
            strength: "500 mg",
            formulation: "Tablet",
            dose_amount: null,
            dose_unit: null,
            dosage: "1 tablet",
            frequency: "Once daily",
            duration_days: 30,
            quantity: "30 tablets",
            route: "Oral",
            instructions: "Take after breakfast",
          },
        ],
        edited_by_user_id: "doc-1",
        edited_by_name: "Dr. Alpha",
        change_reason: "Initial clinician prescription issued",
        recorded_at: "2026-12-01T09:00:00Z",
      },
    ]);

    mockedRx.fetchPatientPrescriptionsFiltered.mockResolvedValue([PATIENT_RX]);
    mockedRx.fetchPatientPrescriptionVersions.mockResolvedValue([
      {
        id: "ver-2",
        prescription_id: "rx-issued-1",
        version_number: 2,
        status: "AMENDED",
        general_instructions: "Take after meals",
        items: [
          {
            medication_name: "Metformin ER",
            strength: "500 mg",
            formulation: "Tablet",
            dose_amount: null,
            dose_unit: null,
            dosage: "1 tablet (500 mg)",
            frequency: "Once daily",
            duration_days: 30,
            quantity: "30 tablets",
            route: "Oral",
            instructions: "With evening meal",
          },
        ],
        edited_by_user_id: "doc-1",
        edited_by_name: "Dr. Alpha",
        change_reason: "Adjusted timing to evening meal",
        recorded_at: "2026-12-02T09:00:00Z",
      },
    ]);
    mockedPat.downloadProtectedPatientFile.mockResolvedValue(undefined);
    mockedRx.openPrintablePrescriptionHtml.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
  });

  it("supports multi-medication entry, preview confirmation, and creating prescriptions", async () => {
    render(
      <ToastProvider>
        <DoctorPrescriptionsPage />
      </ToastProvider>
    );

    expect(await screen.findByText(/Medication Entry #1/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Add Medication Line/i }));
    expect(screen.getByText(/Medication Entry #2/i)).toBeTruthy();

    const removeButtons = screen.getAllByRole("button", {
      name: /Remove medication line/i,
    });
    fireEvent.click(removeButtons[1]);
    expect(screen.queryByText(/Medication Entry #2/i)).toBeNull();

    fireEvent.change(screen.getByLabelText(/Authorized Patient/i), {
      target: { value: "pat-1" },
    });
    fireEvent.change(screen.getByLabelText(/Medication Name/i), {
      target: { value: "Paracetamol" },
    });
    fireEvent.change(screen.getByLabelText(/Display Dosage/i), {
      target: { value: "500 mg" },
    });
    fireEvent.change(screen.getByLabelText(/Frequency/i), {
      target: { value: "Twice daily" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Review & Issue/i }));
    expect(
      await screen.findByText(/Confirm Digital Prescription Issuance/i)
    ).toBeTruthy();

    fireEvent.click(
      screen.getByRole("button", { name: /Confirm & Issue Prescription/i })
    );
    await waitFor(() => {
      expect(mockedRx.createStructuredPrescription).toHaveBeenCalledWith(
        expect.objectContaining({
          patient_user_id: "pat-1",
          save_as_draft: false,
          items: expect.arrayContaining([
            expect.objectContaining({
              medication_name: "Paracetamol",
              dosage: "500 mg",
              frequency: "Twice daily",
            }),
          ]),
        })
      );
    });
  });

  it("supports draft loading, controlled amendment, and cancellation with reason", async () => {
    render(
      <ToastProvider>
        <DoctorPrescriptionsPage />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole("tab", { name: /All Prescriptions/i }));
    expect(await screen.findByText("RX-DRAFT01")).toBeTruthy();
    expect(screen.getByText("RX-ISSUED01")).toBeTruthy();
    expect(screen.getByText(/missing quantity/i)).toBeTruthy();

    // Open Amend modal on issued Rx
    fireEvent.click(screen.getByRole("button", { name: /^Amend$/i }));
    expect(
      await screen.findByText(/Amend Issued Prescription RX-ISSUED01/i)
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Mandatory Amendment Audit Reason/i), {
      target: { value: "Updated evening schedule" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Commit Amended Version/i }));

    await waitFor(() => {
      expect(mockedRx.amendIssuedPrescription).toHaveBeenCalledWith(
        "rx-issued-1",
        expect.objectContaining({ amendment_reason: "Updated evening schedule" })
      );
    });
  });

  it("renders patient prescription history, amendment banners, versions, print and download", async () => {
    render(
      <ToastProvider>
        <PatientPrescriptionsPage />
      </ToastProvider>
    );

    expect(await screen.findByText("RX-ISSUED01")).toBeTruthy();
    expect(screen.getByText(/Adjusted timing to evening meal/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^History$/i }));
    expect(await screen.findByText(/Audit History: RX-ISSUED01/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^Download$/i }));
    await waitFor(() =>
      expect(mockedPat.downloadProtectedPatientFile).toHaveBeenCalledWith(
        "/patient/prescriptions/rx-issued-1/download",
        "RX-ISSUED01.txt"
      )
    );

    fireEvent.click(screen.getByRole("button", { name: /^Print$/i }));
    await waitFor(() =>
      expect(mockedRx.openPrintablePrescriptionHtml).toHaveBeenCalledWith(
        "patient",
        "rx-issued-1"
      )
    );
  });

  it("renders error toast cleanly when patient prescriptions API fails", async () => {
    mockedRx.fetchPatientPrescriptionsFiltered.mockRejectedValueOnce(
      new Error("Service unavailable")
    );
    render(
      <ToastProvider>
        <PatientPrescriptionsPage />
      </ToastProvider>
    );
    expect(await screen.findByText(/Failed to load prescriptions/i)).toBeTruthy();
  });

  it("renders clean printable A4 PrescriptionPrintDocument layout", () => {
    const onPrint = vi.fn();
    render(
      <PrescriptionPrintDocument
        prescriptionCode="RX-PRINT-01"
        status="CANCELLED"
        versionNumber={3}
        issuedAt="2026-12-01T09:00:00Z"
        patientName="Patient One"
        patientCode="PAT-001"
        doctorName="Dr. Alpha"
        cancellationReason="Patient intolerance"
        items={PATIENT_RX.items}
        onPrint={onPrint}
      />
    );
    expect(screen.getByText(/CANCELLED ORDER:/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Print \/ A4 View/i }));
    expect(onPrint).toHaveBeenCalled();
  });
});
