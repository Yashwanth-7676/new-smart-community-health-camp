export type AppointmentLifecycleState =
  | "REQUESTED"
  | "CONFIRMED"
  | "CHECKED_IN"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW"
  | "RESCHEDULED";

export type AppointmentStatus = "UPCOMING" | "COMPLETED" | "CANCELLED";

export type AttendanceStatus =
  "REGISTERED" | "CHECKED_IN" | "ATTENDED" | "MISSED" | "CANCELLED";

export type AvailabilityExceptionType =
  "UNAVAILABLE" | "LEAVE" | "CUSTOM_HOURS" | "BREAK";

export type WaitlistStatus = "WAITING" | "OFFERED" | "CONFIRMED" | "REMOVED" | "EXPIRED";

export interface DoctorWeeklyAvailabilityItem {
  id: string;
  doctor_user_id: string;
  camp_id: string | null;
  camp_title: string | null;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration_minutes: number;
  break_start_time: string | null;
  break_end_time: string | null;
  timezone_name: string;
  is_active: boolean;
  notes: string | null;
}

export interface DoctorAvailabilityExceptionItem {
  id: string;
  doctor_user_id: string;
  camp_id: string | null;
  camp_title: string | null;
  exception_date: string;
  exception_type: AvailabilityExceptionType;
  start_time: string | null;
  end_time: string | null;
  slot_duration_minutes: number | null;
  reason: string | null;
  is_active: boolean;
}

export interface DoctorAvailabilityBundleResponse {
  weekly_rules: DoctorWeeklyAvailabilityItem[];
  exceptions: DoctorAvailabilityExceptionItem[];
}

export interface GeneratedSlotItem {
  camp_id: string;
  camp_title: string;
  location_name: string;
  city: string;
  doctor_user_id: string;
  doctor_name: string;
  specialization: string | null;
  slot_start: string;
  slot_end: string;
  duration_minutes: number;
  congestion_level: "LOW" | "MODERATE" | "HIGH";
}

export interface SchedulingDoctorRecommendation {
  doctor_user_id: string;
  doctor_name: string;
  specialization: string | null;
  available_count: number;
  earliest_slot_start: string;
}

export interface SchedulingCampRecommendation {
  camp_id: string;
  camp_title: string;
  city: string;
  location_name: string;
  available_count: number;
  earliest_slot_start: string;
}

export interface SlotRecommendations {
  earliest_slot: GeneratedSlotItem | null;
  less_congested_slots: GeneratedSlotItem[];
  alternative_dates: string[];
  alternative_doctors: SchedulingDoctorRecommendation[];
  nearby_camps: SchedulingCampRecommendation[];
}

export interface SlotGenerationResponse {
  slots: GeneratedSlotItem[];
  available_dates: string[];
  recommendations: SlotRecommendations;
}

export interface AppointmentHistoryItem {
  id: string;
  from_state: AppointmentLifecycleState | null;
  to_state: AppointmentLifecycleState;
  action: string;
  changed_by_name: string | null;
  reason: string | null;
  note: string | null;
  created_at: string;
}

export interface ScheduledAppointmentItem {
  id: string;
  appointment_reference: string;
  camp_id: string;
  camp_title: string;
  location_name: string;
  city: string;
  patient_user_id: string;
  patient_name: string;
  patient_code: string | null;
  doctor_user_id: string | null;
  doctor_name: string | null;
  doctor_specialization: string | null;
  slot_start: string;
  slot_end: string;
  status: AppointmentStatus;
  lifecycle_state: AppointmentLifecycleState;
  attendance_status: AttendanceStatus;
  reason: string | null;
  cancellation_reason: string | null;
  rescheduled_from_id: string | null;
  created_at: string;
  can_cancel: boolean;
  can_reschedule: boolean;
}

export interface ScheduledAppointmentDetailResponse extends ScheduledAppointmentItem {
  history: AppointmentHistoryItem[];
}

export interface WaitlistEntryItem {
  id: string;
  camp_id: string;
  camp_title: string;
  doctor_user_id: string | null;
  doctor_name: string | null;
  desired_date: string;
  preferred_start_time: string | null;
  status: WaitlistStatus;
  offered_slot_start: string | null;
  offered_slot_end: string | null;
  offer_expires_at: string | null;
  reason: string | null;
  created_at: string;
}

export interface DoctorConflictWarning {
  conflict_type: "APPOINTMENT_OVERLAP" | "LEAVE_OVERLAP";
  detail: string;
  slot_start: string;
  slot_end: string;
}

export interface DoctorScheduleCalendarResponse {
  appointments: ScheduledAppointmentItem[];
  availability: DoctorAvailabilityBundleResponse;
  conflicts: DoctorConflictWarning[];
}

export interface OrganizerDoctorScheduleCoverage {
  doctor_user_id: string;
  doctor_name: string;
  specialization: string | null;
  available_slots_count: number;
  booked_slots_count: number;
  completed_count: number;
  no_show_count: number;
  has_conflict: boolean;
}

export interface OrganizerCampScheduleOverviewResponse {
  camp_id: string;
  camp_title: string;
  start_datetime: string;
  end_datetime: string;
  total_appointments: number;
  confirmed_count: number;
  checked_in_count: number;
  completed_count: number;
  cancelled_count: number;
  no_show_count: number;
  available_slots_count: number;
  booked_slots_count: number;
  doctor_coverage: OrganizerDoctorScheduleCoverage[];
  conflicts: DoctorConflictWarning[];
  appointments: ScheduledAppointmentItem[];
}
