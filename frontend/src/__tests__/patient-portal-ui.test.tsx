import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PatientOverviewPage from "@/app/dashboard/patient/page";
import { ToastProvider } from "@/components/feedback/Toast";
import { DigitalPassCard } from "@/components/patient/DigitalPassCard";
import * as checkinService from "@/services/checkin.service";
import * as patientService from "@/services/patient.service";

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue("data:image/png;base64,MOCKQR"),
  },
}));

vi.mock("@/services/patient.service", () => ({
  fetchPatientOverview: vi.fn(),
  fetchPatientRegistrations: vi.fn(),
  fetchPatientAppointments: vi.fn(),
}));

vi.mock("@/services/checkin.service", () => ({
  fetchPatientDigitalPass: vi.fn(),
  generatePatientDigitalPass: vi.fn(),
}));

const mockedPatient = vi.mocked(patientService);
const mockedCheckin = vi.mocked(checkinService);
const origMatchMedia = window.matchMedia;

function setReducedMotion(enabled: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: enabled && query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("Stage UI-3: Patient Portal Command Center & QR Flip Pass", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setReducedMotion(true);
  });

  afterEach(() => {
    cleanup();
    window.matchMedia = origMatchMedia;
  });

  it("renders Patient Home simplified Command Center with real patient data, next step, and flat KPI cards", async () => {
    mockedPatient.fetchPatientOverview.mockResolvedValue({
      patient_code: "PAT-8821",
      full_name: "Ananya Sharma",
      profile_completion_percent: 85,
      upcoming_appointments: 1,
      registered_camps: 1,
      completed_consultations: 2,
      available_prescriptions: 0,
      pending_appointment_requests: 0,
      unread_notifications: 3,
      next_appointment_camp: "Eastside Heart Camp",
      next_appointment_slot: "2026-12-10T10:30:00Z",
    });

    mockedPatient.fetchPatientRegistrations.mockResolvedValue([
      {
        id: "reg-10",
        camp_id: "camp-10",
        camp_title: "Eastside Heart Camp",
        location_name: "Eastside Community Center",
        city: "Austin",
        camp_start: "2026-12-10T09:00:00Z",
        camp_end: "2026-12-10T16:00:00Z",
        camp_status: "UPCOMING",
        registration_code: "REG-HEART10",
        status: "ATTENDED",
        registered_at: "2026-12-01T08:00:00Z",
        can_cancel: false,
        queue_number: "Q-014",
        queue_status: "WAITING",
        checked_in_at: "2026-12-10T09:15:00Z",
      },
    ]);

    mockedPatient.fetchPatientAppointments.mockResolvedValue([
      {
        id: "appt-10",
        camp_id: "camp-10",
        camp_title: "Eastside Heart Camp",
        location_name: "Eastside Community Center",
        doctor_user_id: "doc-1",
        doctor_name: "Dr. Meera Nair",
        slot_start: "2026-12-10T10:30:00Z",
        slot_end: "2026-12-10T10:50:00Z",
        status: "UPCOMING",
        attendance_status: "REGISTERED",
        reason: "Blood pressure review",
        can_cancel: true,
      },
    ]);

    render(
      <ToastProvider>
        <PatientOverviewPage />
      </ToastProvider>
    );

    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: /Welcome back, Ananya Sharma/i,
      })
    ).toBeInTheDocument();

    // 2D fallback map renders cleanly under reduced-motion
    expect(await screen.findByText("Interactive 2D Camp Map")).toBeInTheDocument();
    expect(screen.getByText("Reduced-Motion Static View")).toBeInTheDocument();

    // Floating summary cards reflect exact patient overview + registration + notifications
    expect(screen.getAllByText("Next Appointment").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Registration Status")).toBeInTheDocument();
    expect(screen.getByText("Notifications")).toBeInTheDocument();
    expect(screen.getAllByText("REG-HEART10").length).toBeGreaterThanOrEqual(1);

    // Waiting zone is auto-selected from patient's own WAITING queue status and shows personal token + What-to-Bring items
    const detailPanel = screen.getByRole("complementary", {
      name: "Waiting & Triage Area details",
    });
    expect(detailPanel).toHaveTextContent("Q-014");
    expect(detailPanel).toHaveTextContent("Digital QR Entry Pass");
    expect(detailPanel).toHaveTextContent("Government Photo ID");

    // Clicking Consultation Rooms updates detail panel with appointment & doctor details
    fireEvent.click(screen.getByRole("button", { name: /Select Consultation Rooms/i }));
    const consultPanel = screen.getByRole("complementary", {
      name: "Consultation Rooms details",
    });
    expect(consultPanel).toHaveTextContent("Dr. Meera Nair");
    expect(consultPanel).toHaveTextContent("Blood pressure review");

    // Flat KPI strip & Quick Actions remain rendered
    expect(screen.getAllByText("Upcoming Appointments").length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole("link", { name: /View Medical Records/i })
    ).toBeInTheDocument();
  });

  it("renders DigitalPassCard as an accessible TiltCard flip pass (front: camp/date/status; back: QR)", async () => {
    mockedCheckin.fetchPatientDigitalPass.mockResolvedValue({
      pass_id: "pass-20",
      registration_id: "reg-20",
      camp_id: "camp-20",
      pass_code: "PASS-20XY",
      qr_payload: "SCHCMS-PASS:v1:token-20",
      status: "ACTIVE",
      expires_at: "2026-12-12T20:00:00Z",
      revoked_at: null,
      used_at: null,
      created_at: "2026-12-01T08:00:00Z",
      camp_title: "Northside Vision Screening",
      camp_start: "2026-12-12T09:00:00Z",
      camp_end: "2026-12-12T15:00:00Z",
      reporting_time: "2026-12-12T08:30:00Z",
      location_name: "Northside Civic Hall",
      address_line: "22 Oak Ave",
      city: "Austin",
      registration_code: "REG-VIS20",
      registration_status: "REGISTERED",
      queue_number: null,
      queue_status: "REGISTERED",
      checked_in_at: null,
      entry_instructions: "Bring photo ID to Gate B.",
    });

    render(
      <ToastProvider>
        <DigitalPassCard registrationId="reg-20" />
      </ToastProvider>
    );

    expect(await screen.findByText("Northside Vision Screening")).toBeInTheDocument();
    expect(screen.getByText("REG-VIS20")).toBeInTheDocument();

    const flipBtn = screen.getByRole("button", { name: /Flip to QR Back/i });
    expect(flipBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(flipBtn);
    expect(screen.getByRole("button", { name: /Show Pass Front/i })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByAltText("QR Pass PASS-20XY")).toHaveAttribute(
      "src",
      "data:image/png;base64,MOCKQR"
    );
  });
});
