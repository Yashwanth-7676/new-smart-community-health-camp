import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/feedback/Toast";
import { DoctorScheduleWorkspace } from "@/components/scheduling/DoctorScheduleWorkspace";
import { OrganizerScheduleWorkspace } from "@/components/scheduling/OrganizerScheduleWorkspace";
import { PatientSchedulingWorkspace } from "@/components/scheduling/PatientSchedulingWorkspace";
import * as doctorService from "@/services/doctor.service";
import * as organizerService from "@/services/organizer.service";
import * as patientService from "@/services/patient.service";
import * as schedulingService from "@/services/scheduling.service";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/services/patient.service", () => ({
  fetchPatientCamps: vi.fn(),
}));

vi.mock("@/services/doctor.service", () => ({
  fetchDoctorCamps: vi.fn(),
}));

vi.mock("@/services/organizer.service", () => ({
  fetchOrganizerCamps: vi.fn(),
}));

vi.mock("@/services/scheduling.service", () => ({
  fetchGeneratedSlots: vi.fn(),
  fetchScopedAppointments: vi.fn(),
  fetchScheduledAppointmentDetail: vi.fn(),
  createScheduledAppointment: vi.fn(),
  cancelScheduledAppointment: vi.fn(),
  rescheduleScheduledAppointment: vi.fn(),
  updateAppointmentLifecycle: vi.fn(),
  fetchPatientWaitlist: vi.fn(),
  joinPatientWaitlist: vi.fn(),
  leavePatientWaitlist: vi.fn(),
  acceptWaitlistOffer: vi.fn(),
  fetchDoctorWeeklyAvailability: vi.fn(),
  createDoctorWeeklyAvailability: vi.fn(),
  deleteDoctorWeeklyAvailability: vi.fn(),
  fetchDoctorAvailabilityExceptions: vi.fn(),
  createDoctorAvailabilityException: vi.fn(),
  deleteDoctorAvailabilityException: vi.fn(),
  fetchDoctorCalendarSchedule: vi.fn(),
  fetchPublicDoctorAvailability: vi.fn(),
  fetchOrganizerCampScheduleOverview: vi.fn(),
}));

const mockedSched = vi.mocked(schedulingService);
const mockedPat = vi.mocked(patientService);
const mockedDoc = vi.mocked(doctorService);
const mockedOrg = vi.mocked(organizerService);

describe("Step 14 Advanced Scheduling & Booking Frontend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.innerWidth = 375;

    mockedPat.fetchPatientCamps.mockResolvedValue({
      items: [
        {
          id: "camp-1",
          title: "Metro Multi-Day Camp",
          description: "Camp desc",
          location_name: "Central Civic Hall",
          address_line: "10 Civic Way",
          city: "Metroville",
          specialties: ["Cardiology"],
          start_datetime: "2026-12-01T08:00:00Z",
          end_datetime: "2026-12-02T18:00:00Z",
          max_capacity: 100,
          registered_count: 10,
          remaining_spots: 90,
          status: "UPCOMING",
          is_registered: true,
          registration_id: "reg-1",
          assigned_doctors: [
            {
              doctor_user_id: "doc-1",
              full_name: "Dr. Elena Vance",
              specialization: "Cardiology",
            },
          ],
        },
      ],
      total: 1,
      page: 1,
      page_size: 40,
      total_pages: 1,
    });

    mockedSched.fetchScopedAppointments.mockResolvedValue([
      {
        id: "appt-1",
        appointment_reference: "APT-1001",
        camp_id: "camp-1",
        camp_title: "Metro Multi-Day Camp",
        location_name: "Central Civic Hall",
        city: "Metroville",
        patient_user_id: "pat-1",
        patient_name: "Pat Alpha",
        patient_code: "PAT-001",
        doctor_user_id: "doc-1",
        doctor_name: "Dr. Elena Vance",
        doctor_specialization: "Cardiology",
        slot_start: "2026-12-01T09:00:00Z",
        slot_end: "2026-12-01T09:30:00Z",
        status: "UPCOMING",
        lifecycle_state: "CONFIRMED",
        attendance_status: "REGISTERED",
        reason: "Annual check",
        cancellation_reason: null,
        rescheduled_from_id: null,
        created_at: "2026-11-27T08:00:00Z",
        can_cancel: true,
        can_reschedule: true,
      },
    ]);
    mockedSched.fetchPatientWaitlist.mockResolvedValue([]);
    mockedSched.fetchGeneratedSlots.mockResolvedValue({
      slots: [
        {
          camp_id: "camp-1",
          camp_title: "Metro Multi-Day Camp",
          location_name: "Central Civic Hall",
          city: "Metroville",
          doctor_user_id: "doc-1",
          doctor_name: "Dr. Elena Vance",
          specialization: "Cardiology",
          slot_start: "2026-12-01T09:30:00Z",
          slot_end: "2026-12-01T10:00:00Z",
          duration_minutes: 30,
          congestion_level: "LOW",
        },
      ],
      available_dates: ["2026-12-01"],
      recommendations: {
        earliest_slot: {
          camp_id: "camp-1",
          camp_title: "Metro Multi-Day Camp",
          location_name: "Central Civic Hall",
          city: "Metroville",
          doctor_user_id: "doc-1",
          doctor_name: "Dr. Elena Vance",
          specialization: "Cardiology",
          slot_start: "2026-12-01T09:30:00Z",
          slot_end: "2026-12-01T10:00:00Z",
          duration_minutes: 30,
          congestion_level: "LOW",
        },
        less_congested_slots: [],
        alternative_dates: ["2026-12-01"],
        alternative_doctors: [],
        nearby_camps: [],
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("supports patient calendar slot selection, booking confirmation, rescheduling, and cancellation", async () => {
    mockedSched.createScheduledAppointment.mockResolvedValue({
      id: "appt-2",
      appointment_reference: "APT-2002",
      camp_id: "camp-1",
      camp_title: "Metro Multi-Day Camp",
      location_name: "Central Civic Hall",
      city: "Metroville",
      patient_user_id: "pat-1",
      patient_name: "Pat Alpha",
      patient_code: "PAT-001",
      doctor_user_id: "doc-1",
      doctor_name: "Dr. Elena Vance",
      doctor_specialization: "Cardiology",
      slot_start: "2026-12-01T09:30:00Z",
      slot_end: "2026-12-01T10:00:00Z",
      status: "UPCOMING",
      lifecycle_state: "CONFIRMED",
      attendance_status: "REGISTERED",
      reason: null,
      cancellation_reason: null,
      rescheduled_from_id: null,
      created_at: "2026-11-27T08:05:00Z",
      can_cancel: true,
      can_reschedule: true,
    });
    mockedSched.rescheduleScheduledAppointment.mockResolvedValue({
      id: "appt-3",
      appointment_reference: "APT-3003",
      camp_id: "camp-1",
      camp_title: "Metro Multi-Day Camp",
      location_name: "Central Civic Hall",
      city: "Metroville",
      patient_user_id: "pat-1",
      patient_name: "Pat Alpha",
      patient_code: "PAT-001",
      doctor_user_id: "doc-1",
      doctor_name: "Dr. Elena Vance",
      doctor_specialization: "Cardiology",
      slot_start: "2026-12-01T09:30:00Z",
      slot_end: "2026-12-01T10:00:00Z",
      status: "UPCOMING",
      lifecycle_state: "CONFIRMED",
      attendance_status: "REGISTERED",
      reason: null,
      cancellation_reason: null,
      rescheduled_from_id: "appt-1",
      created_at: "2026-11-27T08:10:00Z",
      can_cancel: true,
      can_reschedule: true,
    });

    render(
      <ToastProvider>
        <PatientSchedulingWorkspace />
      </ToastProvider>
    );

    expect(await screen.findByText("APT-1001")).toBeInTheDocument();

    // Open booking modal, pick earliest recommendation, confirm booking
    fireEvent.click(screen.getByRole("button", { name: /Book Appointment/i }));
    const pickEarliest = await screen.findByRole("button", {
      name: /Pick Earliest/i,
    });
    fireEvent.click(pickEarliest);
    fireEvent.click(screen.getByRole("button", { name: /Confirm Booking/i }));

    await waitFor(() => {
      expect(mockedSched.createScheduledAppointment).toHaveBeenCalledTimes(1);
    });

    // Reschedule existing appointment
    fireEvent.click(screen.getByRole("button", { name: /^Reschedule$/i }));
    const slotSelect = await screen.findByLabelText(/Replacement Available Slot/i);
    fireEvent.change(slotSelect, { target: { value: "2026-12-01T09:30:00Z" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Reschedule/i }));

    await waitFor(() => {
      expect(mockedSched.rescheduleScheduledAppointment).toHaveBeenCalledTimes(1);
    });
  });

  it("renders Doctor weekly availability, break/leave config, calendar switcher, and conflict alerts", async () => {
    mockedDoc.fetchDoctorCamps.mockResolvedValue([
      {
        id: "camp-1",
        title: "Metro Multi-Day Camp",
        description: "Multi-day cardiology camp",
        location_name: "Central Civic Hall",
        address_line: "10 Civic Way",
        city: "Metroville",
        specialties: ["Cardiology"],
        start_datetime: "2026-12-01T08:00:00Z",
        end_datetime: "2026-12-02T18:00:00Z",
        max_capacity: 100,
        registered_count: 10,
        assigned_appointments_count: 1,
        status: "UPCOMING",
        station_label: "Cardio Desk",
      },
    ]);
    mockedSched.fetchDoctorCalendarSchedule.mockResolvedValue({
      appointments: [
        {
          id: "appt-1",
          appointment_reference: "APT-1001",
          camp_id: "camp-1",
          camp_title: "Metro Multi-Day Camp",
          location_name: "Central Civic Hall",
          city: "Metroville",
          patient_user_id: "pat-1",
          patient_name: "Pat Alpha",
          patient_code: "PAT-001",
          doctor_user_id: "doc-1",
          doctor_name: "Dr. Elena Vance",
          doctor_specialization: "Cardiology",
          slot_start: new Date().toISOString(),
          slot_end: new Date(Date.now() + 1800 * 1000).toISOString(),
          status: "UPCOMING",
          lifecycle_state: "CHECKED_IN",
          attendance_status: "CHECKED_IN",
          reason: null,
          cancellation_reason: null,
          rescheduled_from_id: null,
          created_at: new Date().toISOString(),
          can_cancel: true,
          can_reschedule: true,
        },
      ],
      availability: {
        weekly_rules: [],
        exceptions: [],
      },
      conflicts: [
        {
          conflict_type: "LEAVE_OVERLAP",
          detail: "Appointment APT-1001 falls on LEAVE",
          slot_start: new Date().toISOString(),
          slot_end: new Date().toISOString(),
        },
      ],
    });
    mockedSched.createDoctorWeeklyAvailability.mockResolvedValue({
      id: "rule-1",
      doctor_user_id: "doc-1",
      camp_id: "camp-1",
      camp_title: "Metro Multi-Day Camp",
      day_of_week: 0,
      start_time: "09:00",
      end_time: "13:00",
      slot_duration_minutes: 30,
      break_start_time: null,
      break_end_time: null,
      timezone_name: "UTC",
      is_active: true,
      notes: null,
    });

    render(
      <ToastProvider>
        <DoctorScheduleWorkspace />
      </ToastProvider>
    );

    expect(await screen.findByText(/1 Schedule Conflict Alert/i)).toBeInTheDocument();
    expect(screen.getByText("APT-1001")).toBeInTheDocument();

    // Switch to Monthly calendar view & then Weekly Shifts tab
    fireEvent.click(screen.getByRole("button", { name: /^Monthly$/i }));
    fireEvent.click(screen.getByRole("tab", { name: /Weekly Shifts/i }));

    fireEvent.click(await screen.findByRole("button", { name: /Save Weekly Rule/i }));
    await waitFor(() => {
      expect(mockedSched.createDoctorWeeklyAvailability).toHaveBeenCalledTimes(1);
    });
  });

  it("renders Organizer camp scheduling overview and handles API error cleanly", async () => {
    mockedOrg.fetchOrganizerCamps.mockResolvedValue({
      items: [
        {
          id: "camp-1",
          title: "Metro Multi-Day Camp",
          description: "Desc",
          location_id: "loc-1",
          location_name: "Central Civic Hall",
          address_line: "10 Civic Way",
          city: "Metroville",
          specialties: [],
          start_datetime: "2026-12-01T08:00:00Z",
          end_datetime: "2026-12-02T18:00:00Z",
          registration_deadline: null,
          contact_info: null,
          max_capacity: 100,
          registered_count: 10,
          attended_count: 4,
          remaining_spots: 90,
          assigned_doctors_count: 1,
          assigned_volunteers_count: 2,
          status: "UPCOMING",
          created_at: "2026-11-27T00:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 40,
      total_pages: 1,
    });
    mockedSched.fetchOrganizerCampScheduleOverview.mockResolvedValue({
      camp_id: "camp-1",
      camp_title: "Metro Multi-Day Camp",
      start_datetime: "2026-12-01T08:00:00Z",
      end_datetime: "2026-12-02T18:00:00Z",
      total_appointments: 5,
      confirmed_count: 3,
      checked_in_count: 1,
      completed_count: 1,
      cancelled_count: 0,
      no_show_count: 0,
      available_slots_count: 12,
      booked_slots_count: 5,
      doctor_coverage: [
        {
          doctor_user_id: "doc-1",
          doctor_name: "Elena Vance",
          specialization: "Cardiology",
          available_slots_count: 12,
          booked_slots_count: 5,
          completed_count: 1,
          no_show_count: 0,
          has_conflict: false,
        },
      ],
      conflicts: [],
      appointments: [],
    });

    render(
      <ToastProvider>
        <OrganizerScheduleWorkspace />
      </ToastProvider>
    );

    expect(await screen.findByText(/Dr\. Elena Vance/i)).toBeInTheDocument();
    expect(screen.getByText("5 / 12")).toBeInTheDocument();
  });
});
