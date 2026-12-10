import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import DoctorOverviewPage from "@/app/dashboard/doctor/page";
import { ToastProvider } from "@/components/feedback/Toast";
import * as doctorService from "@/services/doctor.service";

vi.mock("@/services/doctor.service", () => ({
  fetchDoctorOverview: vi.fn(),
}));

const mockedDoctor = vi.mocked(doctorService);
const origMatchMedia = window.matchMedia;

function enableReducedMotion() {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe("Stage UI-4: Doctor Portal Command Center", () => {
  beforeAll(async () => {
    // Pre-warm the dynamically imported Recharts bundle so cold Vite transform
    // does not eat into the first test's 5000ms execution budget.
    await import("@/components/doctor/DoctorWorkloadChart");
  });

  beforeEach(() => {
    vi.clearAllMocks();
    enableReducedMotion();
  });

  afterEach(() => {
    cleanup();
    window.matchMedia = origMatchMedia;
  });

  it("renders verified doctor home focused on consultation room, real today queue, current patient, and waiting count", async () => {
    mockedDoctor.fetchDoctorOverview.mockResolvedValue({
      doctor_name: "Arjun Rao",
      specialization: "General Medicine",
      qualifications: "MBBS, MD",
      license_number: "MED-99210",
      verification_status: "APPROVED",
      availability_status: "AVAILABLE",
      years_experience: 11,
      bio: "Primary community care lead",
      today_appointments: 3,
      upcoming_appointments: 4,
      completed_consultations: 12,
      pending_consultations: 2,
      assigned_camps: 1,
      total_patients_treated: 18,
      unread_notifications: 1,
      today_schedule: [
        {
          id: "appt-1",
          camp_id: "camp-1",
          camp_title: "Central Care Camp",
          location_name: "Town Civic Hall",
          patient_user_id: "p1",
          patient_name: "Kavita Joshi",
          patient_code: "PAT-101",
          patient_city: "Austin",
          slot_start: "2026-11-29T10:00:00Z",
          slot_end: "2026-11-29T10:20:00Z",
          status: "UPCOMING",
          attendance_status: "CHECKED_IN",
          reason: "Blood sugar follow-up",
          consultation_id: "cons-1",
          consultation_status: "IN_PROGRESS",
        },
        {
          id: "appt-2",
          camp_id: "camp-1",
          camp_title: "Central Care Camp",
          location_name: "Town Civic Hall",
          patient_user_id: "p2",
          patient_name: "Rohan Das",
          patient_code: "PAT-102",
          patient_city: "Austin",
          slot_start: "2026-11-29T10:30:00Z",
          slot_end: "2026-11-29T10:50:00Z",
          status: "UPCOMING",
          attendance_status: "REGISTERED",
          reason: null,
          consultation_id: null,
          consultation_status: null,
        },
        {
          id: "appt-3",
          camp_id: "camp-1",
          camp_title: "Central Care Camp",
          location_name: "Town Civic Hall",
          patient_user_id: "p3",
          patient_name: "Sita Verma",
          patient_code: "PAT-103",
          patient_city: "Austin",
          slot_start: "2026-11-29T09:00:00Z",
          slot_end: "2026-11-29T09:20:00Z",
          status: "COMPLETED",
          attendance_status: "ATTENDED",
          reason: "Routine check",
          consultation_id: "cons-0",
          consultation_status: "COMPLETED",
        },
      ],
      upcoming_schedule: [],
      recent_consultations: [],
      assigned_camp_summaries: [
        {
          id: "camp-1",
          title: "Central Care Camp",
          description: "General health camp",
          location_name: "Town Civic Hall",
          address_line: "100 Main St",
          city: "Austin",
          specialties: ["General Medicine"],
          start_datetime: "2026-11-29T08:30:00Z",
          end_datetime: "2026-11-29T16:00:00Z",
          max_capacity: 50,
          registered_count: 34,
          assigned_appointments_count: 3,
          status: "ONGOING",
          station_label: "Room 3B",
        },
      ],
      weekly_activity: [{ date: "2026-11-29", appointments: 3, consultations: 1 }],
    });

    render(
      <ToastProvider>
        <DoctorOverviewPage />
      </ToastProvider>
    );

    expect(
      await screen.findByRole("heading", { level: 1, name: /Dr\. Arjun Rao/i })
    ).toBeInTheDocument();

    // Reduced motion swaps cleanly to Interactive 2D Camp Map
    expect(await screen.findByText("Interactive 2D Camp Map")).toBeInTheDocument();
    expect(screen.getByText("Reduced-Motion Static View")).toBeInTheDocument();

    // Floating Command Cards show real queue, current patient, waiting count (= 2 UPCOMING), and verification
    expect(screen.getByText("Today's Queue")).toBeInTheDocument();
    expect(screen.getByText("Waiting Count")).toBeInTheDocument();
    expect(screen.getAllByText("Kavita Joshi").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("APPROVED").length).toBeGreaterThanOrEqual(1);

    // Consultation room DetailPanel defaults to the doctor's Room 3B & current patient info
    const roomPanel = screen.getByRole("complementary", { name: "Room 3B details" });
    expect(roomPanel).toHaveTextContent("Kavita Joshi");
    expect(roomPanel).toHaveTextContent("Blood sugar follow-up");
    expect(screen.getByRole("link", { name: "Write Prescription" })).toHaveAttribute(
      "href",
      "/dashboard/doctor/prescriptions"
    );

    // Clicking Queue zone switches DetailPanel cleanly to today's appointment queue
    fireEvent.click(
      screen.getByRole("button", { name: /Select Today's Appointment Queue/i })
    );
    expect(
      screen.getByRole("complementary", { name: "Today's Appointment Queue details" })
    ).toHaveTextContent("Rohan Das");
  });

  it("disables restricted clinical actions with explicit explanation when doctor is not verified", async () => {
    mockedDoctor.fetchDoctorOverview.mockResolvedValue({
      doctor_name: "Priya Sen",
      specialization: "Pediatrics",
      qualifications: "MBBS",
      license_number: "MED-00412",
      verification_status: "PENDING",
      availability_status: "AVAILABLE",
      years_experience: 4,
      bio: null,
      today_appointments: 0,
      upcoming_appointments: 0,
      completed_consultations: 0,
      pending_consultations: 0,
      assigned_camps: 0,
      total_patients_treated: 0,
      unread_notifications: 0,
      today_schedule: [],
      upcoming_schedule: [],
      recent_consultations: [],
      assigned_camp_summaries: [],
      weekly_activity: [],
    });

    render(
      <ToastProvider>
        <DoctorOverviewPage />
      </ToastProvider>
    );

    expect(
      await screen.findByText(
        /Doctor Verification Pending — Clinical Actions Restricted/i
      )
    ).toBeInTheDocument();

    expect(screen.getByRole("button", { name: /Consultations Locked/i })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Consultations \(Verified Only\)/i })
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Write Prescription \(Verified Only\)/i })
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Add Medical Record \(Verified Only\)/i })
    ).toBeDisabled();

    const accessSwitch = screen.getByRole("switch", {
      name: "Clinical Consultation Access",
    });
    expect(accessSwitch).toBeDisabled();
    expect(accessSwitch).toHaveAttribute("aria-checked", "false");
  });
});
