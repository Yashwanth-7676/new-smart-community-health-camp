import { apiRequest } from "@/services/api-client";
import type {
  AvailabilityExceptionType,
  DoctorAvailabilityBundleResponse,
  DoctorAvailabilityExceptionItem,
  DoctorScheduleCalendarResponse,
  DoctorWeeklyAvailabilityItem,
  OrganizerCampScheduleOverviewResponse,
  ScheduledAppointmentDetailResponse,
  ScheduledAppointmentItem,
  SlotGenerationResponse,
  WaitlistEntryItem,
} from "@/types/scheduling";

export async function fetchGeneratedSlots(params?: {
  campId?: string;
  doctorUserId?: string;
  targetDate?: string;
  fallbackLegacy?: boolean;
}): Promise<SlotGenerationResponse> {
  const qs = new URLSearchParams();
  if (params?.campId) qs.set("camp_id", params.campId);
  if (params?.doctorUserId) qs.set("doctor_user_id", params.doctorUserId);
  if (params?.targetDate) qs.set("target_date", params.targetDate);
  if (params?.fallbackLegacy) qs.set("fallback_legacy", "true");
  return apiRequest<SlotGenerationResponse>(`/appointments/slots?${qs.toString()}`, {
    cache: "no-store",
  });
}

export async function fetchScopedAppointments(
  campId?: string
): Promise<ScheduledAppointmentItem[]> {
  const qs = campId ? `?camp_id=${campId}` : "";
  return apiRequest<ScheduledAppointmentItem[]>(`/appointments${qs}`, {
    cache: "no-store",
  });
}

export async function fetchScheduledAppointmentDetail(
  appointmentId: string
): Promise<ScheduledAppointmentDetailResponse> {
  return apiRequest<ScheduledAppointmentDetailResponse>(
    `/appointments/${appointmentId}`,
    { cache: "no-store" }
  );
}

export async function createScheduledAppointment(payload: {
  camp_id: string;
  doctor_user_id: string;
  slot_start: string;
  reason?: string;
}): Promise<ScheduledAppointmentItem> {
  return apiRequest<ScheduledAppointmentItem>("/appointments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function cancelScheduledAppointment(
  appointmentId: string,
  reason?: string
): Promise<ScheduledAppointmentItem> {
  return apiRequest<ScheduledAppointmentItem>(`/appointments/${appointmentId}/cancel`, {
    method: "PATCH",
    body: JSON.stringify({ reason: reason || null }),
  });
}

export async function rescheduleScheduledAppointment(
  appointmentId: string,
  payload: {
    new_slot_start: string;
    new_doctor_user_id?: string | null;
    reason?: string;
  }
): Promise<ScheduledAppointmentItem> {
  return apiRequest<ScheduledAppointmentItem>(
    `/appointments/${appointmentId}/reschedule`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function updateAppointmentLifecycle(
  appointmentId: string,
  lifecycleState: "CONFIRMED" | "CHECKED_IN" | "IN_PROGRESS" | "COMPLETED" | "NO_SHOW",
  note?: string
): Promise<ScheduledAppointmentItem> {
  return apiRequest<ScheduledAppointmentItem>(`/appointments/${appointmentId}/status`, {
    method: "PATCH",
    body: JSON.stringify({
      lifecycle_state: lifecycleState,
      note: note || null,
    }),
  });
}

export async function fetchPatientWaitlist(): Promise<WaitlistEntryItem[]> {
  return apiRequest<WaitlistEntryItem[]>("/appointments/waitlist", {
    cache: "no-store",
  });
}

export async function joinPatientWaitlist(payload: {
  camp_id: string;
  desired_date: string;
  doctor_user_id?: string | null;
  preferred_start_time?: string | null;
  reason?: string;
}): Promise<WaitlistEntryItem> {
  return apiRequest<WaitlistEntryItem>("/appointments/waitlist", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function leavePatientWaitlist(
  waitlistId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/appointments/waitlist/${waitlistId}`, {
    method: "DELETE",
  });
}

export async function acceptWaitlistOffer(
  waitlistId: string
): Promise<ScheduledAppointmentItem> {
  return apiRequest<ScheduledAppointmentItem>(
    `/appointments/waitlist/${waitlistId}/accept`,
    { method: "POST" }
  );
}

export async function fetchDoctorWeeklyAvailability(): Promise<
  DoctorWeeklyAvailabilityItem[]
> {
  return apiRequest<DoctorWeeklyAvailabilityItem[]>("/doctor/availability/weekly", {
    cache: "no-store",
  });
}

export async function createDoctorWeeklyAvailability(payload: {
  camp_id?: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  break_start_time?: string | null;
  break_end_time?: string | null;
  timezone_name?: string;
  notes?: string;
}): Promise<DoctorWeeklyAvailabilityItem> {
  return apiRequest<DoctorWeeklyAvailabilityItem>("/doctor/availability/weekly", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteDoctorWeeklyAvailability(
  ruleId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/doctor/availability/weekly/${ruleId}`, {
    method: "DELETE",
  });
}

export async function fetchDoctorAvailabilityExceptions(): Promise<
  DoctorAvailabilityExceptionItem[]
> {
  return apiRequest<DoctorAvailabilityExceptionItem[]>(
    "/doctor/availability/exceptions",
    { cache: "no-store" }
  );
}

export async function createDoctorAvailabilityException(payload: {
  camp_id?: string | null;
  exception_date: string;
  exception_type: AvailabilityExceptionType;
  start_time?: string | null;
  end_time?: string | null;
  slot_duration_minutes?: number | null;
  reason?: string;
}): Promise<DoctorAvailabilityExceptionItem> {
  return apiRequest<DoctorAvailabilityExceptionItem>("/doctor/availability/exceptions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteDoctorAvailabilityException(
  excId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/doctor/availability/exceptions/${excId}`, {
    method: "DELETE",
  });
}

export async function fetchDoctorCalendarSchedule(): Promise<DoctorScheduleCalendarResponse> {
  return apiRequest<DoctorScheduleCalendarResponse>("/doctor/schedule", {
    cache: "no-store",
  });
}

export async function fetchPublicDoctorAvailability(
  doctorUserId: string
): Promise<DoctorAvailabilityBundleResponse> {
  return apiRequest<DoctorAvailabilityBundleResponse>(
    `/appointments/availability?doctor_user_id=${doctorUserId}`,
    { cache: "no-store" }
  );
}

export async function fetchOrganizerCampScheduleOverview(
  campId: string
): Promise<OrganizerCampScheduleOverviewResponse> {
  return apiRequest<OrganizerCampScheduleOverviewResponse>(
    `/organizer/camps/${campId}/schedule`,
    { cache: "no-store" }
  );
}
