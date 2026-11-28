import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CampCheckinWorkspace } from "@/components/checkin/CampCheckinWorkspace";
import { ToastProvider } from "@/components/feedback/Toast";
import { DigitalPassCard } from "@/components/patient/DigitalPassCard";
import * as checkinService from "@/services/checkin.service";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("qrcode", () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue("data:image/png;base64,MOCKQR"),
  },
}));

vi.mock("@/services/checkin.service", () => ({
  fetchPatientDigitalPass: vi.fn(),
  generatePatientDigitalPass: vi.fn(),
  fetchCheckinCampChoices: vi.fn(),
  validateCheckinQr: vi.fn(),
  scanCheckinQr: vi.fn(),
  manualLookupCheckin: vi.fn(),
  commitManualCheckin: vi.fn(),
  fetchCheckinOverview: vi.fn(),
  fetchCheckinRecords: vi.fn(),
  updateQueueStatus: vi.fn(),
  correctCheckinRecord: vi.fn(),
  fetchCheckinAudits: vi.fn(),
}));

const mockedService = vi.mocked(checkinService);

describe("Step 13 QR Pass & Digital Check-In Frontend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window.navigator, "onLine", {
      value: true,
      configurable: true,
    });
    window.innerWidth = 375;

    mockedService.fetchCheckinCampChoices.mockResolvedValue([
      {
        id: "camp-1",
        title: "Metro Community Screening",
        location_name: "Central Civic Hall",
        city: "Metroville",
        start_datetime: "2026-12-01T09:00:00Z",
        end_datetime: "2026-12-01T15:00:00Z",
        lifecycle_state: "IN_PROGRESS",
        registered_count: 10,
        checked_in_count: 4,
      },
    ]);
    mockedService.fetchCheckinOverview.mockResolvedValue({
      camp_id: "camp-1",
      camp_title: "Metro Community Screening",
      location_name: "Central Civic Hall",
      city: "Metroville",
      total_registered: 10,
      checked_in_count: 4,
      not_arrived_count: 6,
      cancelled_count: 0,
      waiting_count: 2,
      in_service_count: 1,
      completed_queue_count: 1,
      checkin_progress_percent: 40,
      recent_checkins: [],
      staff_activity: [],
    });
    mockedService.fetchCheckinRecords.mockResolvedValue([]);
    mockedService.fetchCheckinAudits.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders patient Digital Health Camp Pass with QR code, queue status, and fullscreen mobile dialog", async () => {
    mockedService.fetchPatientDigitalPass.mockResolvedValue({
      pass_id: "pass-1",
      registration_id: "reg-1",
      camp_id: "camp-1",
      pass_code: "PASS-99AA",
      qr_payload: "SCHCMS-PASS:v1:secure-token",
      status: "ACTIVE",
      expires_at: "2026-12-01T21:00:00Z",
      revoked_at: null,
      used_at: null,
      created_at: "2026-11-27T08:00:00Z",
      camp_title: "Metro Community Screening",
      camp_start: "2026-12-01T09:00:00Z",
      camp_end: "2026-12-01T15:00:00Z",
      reporting_time: "2026-12-01T08:30:00Z",
      location_name: "Central Civic Hall",
      address_line: "10 Civic Way",
      city: "Metroville",
      registration_code: "REG-ABCD1234",
      registration_status: "ATTENDED",
      queue_number: "Q-007",
      queue_status: "CHECKED_IN",
      checked_in_at: "2026-12-01T08:45:00Z",
      entry_instructions: "Proceed to Gate A triage desk.",
    });

    render(
      <ToastProvider>
        <DigitalPassCard registrationId="reg-1" />
      </ToastProvider>
    );

    expect(await screen.findByText("Metro Community Screening")).toBeInTheDocument();
    expect(screen.getByText("REG-ABCD1234")).toBeInTheDocument();
    expect(screen.getByText("Q-007")).toBeInTheDocument();
    expect(screen.getByAltText("QR Pass PASS-99AA")).toHaveAttribute(
      "src",
      "data:image/png;base64,MOCKQR"
    );

    fireEvent.click(screen.getByRole("button", { name: /Full-Screen Mobile/i }));
    expect(
      await screen.findByAltText("Mobile Fullscreen QR PASS-99AA")
    ).toBeInTheDocument();
  });

  it("handles QR check-in success and duplicate scan rejection cleanly", async () => {
    mockedService.scanCheckinQr
      .mockResolvedValueOnce({
        status: "CHECKED_IN",
        message: "Check-in verified. Assigned queue Q-001.",
        confirmation: {
          registration_id: "reg-1",
          registration_code: "REG-101",
          pass_code: "PASS-101",
          camp_id: "camp-1",
          camp_title: "Metro Community Screening",
          patient_display_name: "Alice Patient",
          patient_code: "PAT-001",
          registration_status: "ATTENDED",
          queue_number: "Q-001",
          queue_status: "CHECKED_IN",
          checked_in_at: "2026-12-01T09:05:00Z",
          event_id: "evt-1",
          method: "QR_SCAN",
        },
      })
      .mockRejectedValueOnce(new Error("Patient is already checked in for this camp."));

    render(
      <ToastProvider>
        <CampCheckinWorkspace roleScope="VOLUNTEER" />
      </ToastProvider>
    );

    const tokenField = await screen.findByLabelText(/QR Token Payload/i);
    fireEvent.change(tokenField, {
      target: { value: "SCHCMS-PASS:v1:valid-token-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Check In/i }));

    expect(await screen.findByText(/Checked In · Queue Q-001/i)).toBeInTheDocument();

    fireEvent.change(tokenField, {
      target: { value: "SCHCMS-PASS:v1:valid-token-2" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Verify & Check In/i }));

    expect(await screen.findByText("Already Checked In")).toBeInTheDocument();
  });

  it("guides staff when camera permission is denied and allows manual lookup fallback", async () => {
    const deniedErr = new Error("Permission denied");
    deniedErr.name = "NotAllowedError";
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: vi.fn().mockRejectedValue(deniedErr),
      },
      configurable: true,
    });

    mockedService.manualLookupCheckin.mockResolvedValue({
      eligible_for_checkin: true,
      reason: "Registration eligible for manual check-in.",
      confirmation: {
        registration_id: "reg-2",
        registration_code: "REG-102",
        pass_code: "PASS-102",
        camp_id: "camp-1",
        camp_title: "Metro Community Screening",
        patient_display_name: "Bob Patient",
        patient_code: "PAT-002",
        registration_status: "REGISTERED",
        queue_number: null,
        queue_status: "REGISTERED",
        checked_in_at: null,
        event_id: null,
        method: null,
      },
    });
    mockedService.commitManualCheckin.mockResolvedValue({
      status: "CHECKED_IN",
      message: "Check-in verified. Assigned queue Q-002.",
      confirmation: {
        registration_id: "reg-2",
        registration_code: "REG-102",
        pass_code: "PASS-102",
        camp_id: "camp-1",
        camp_title: "Metro Community Screening",
        patient_display_name: "Bob Patient",
        patient_code: "PAT-002",
        registration_status: "ATTENDED",
        queue_number: "Q-002",
        queue_status: "CHECKED_IN",
        checked_in_at: "2026-12-01T09:15:00Z",
        event_id: "evt-2",
        method: "MANUAL_LOOKUP",
      },
    });

    render(
      <ToastProvider>
        <CampCheckinWorkspace roleScope="VOLUNTEER" />
      </ToastProvider>
    );

    const startCam = await screen.findByRole("button", {
      name: /Start Camera/i,
    });
    fireEvent.click(startCam);

    expect(await screen.findByText(/Camera permission denied/i)).toBeInTheDocument();

    const refInput = screen.getByLabelText(/Registration Reference/i);
    fireEvent.change(refInput, { target: { value: "REG-102" } });
    fireEvent.click(screen.getByRole("button", { name: /^Lookup$/i }));

    expect(await screen.findByText("Bob Patient")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Confirm Manual Check-In/i }));

    expect(await screen.findByText(/Manual Check-In · Queue Q-002/i)).toBeInTheDocument();
  });

  it("shows offline status and blocks unverified offline check-ins", async () => {
    render(
      <ToastProvider>
        <CampCheckinWorkspace roleScope="VOLUNTEER" />
      </ToastProvider>
    );

    await screen.findByLabelText(/QR Token Payload/i);

    Object.defineProperty(window.navigator, "onLine", {
      value: false,
      configurable: true,
    });
    fireEvent(window, new Event("offline"));

    expect(await screen.findByText(/Offline mode detected/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Verify & Check In/i })).toBeDisabled();
    });
    expect(mockedService.scanCheckinQr).not.toHaveBeenCalled();
  });
});
