import type {
  AppointmentStatus,
  ApprovalStatus,
  AttendanceStatus,
  CampStatus,
} from "@/types/auth";
import type { RegistrationStatus } from "@/types/patient";

export interface OrganizerLocationItem {
  id: string;
  name: string;
  address_line: string;
  city: string;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  venue_capacity: number | null;
  accessibility_info: string | null;
  max_stations: number;
  can_edit: boolean;
  created_at: string;
}

export interface OrganizerCampItem {
  id: string;
  title: string;
  description: string;
  location_id: string;
  location_name: string;
  address_line: string;
  city: string;
  specialties: string[];
  start_datetime: string;
  end_datetime: string;
  registration_deadline: string | null;
  contact_info: string | null;
  max_capacity: number;
  registered_count: number;
  attended_count: number;
  remaining_spots: number;
  assigned_doctors_count: number;
  assigned_volunteers_count: number;
  status: CampStatus;
  created_at: string;
}

export interface OrganizerEligibleDoctorItem {
  user_id: string;
  full_name: string;
  specialization: string;
  qualifications: string;
  verification_status: ApprovalStatus;
  availability_status: string;
  active_assignments_count: number;
  configured_slots_count: number;
}

export interface OrganizerDoctorAssignmentItem {
  assignment_id: string;
  camp_id: string;
  camp_title: string;
  doctor_user_id: string;
  doctor_name: string;
  specialization: string;
  availability_status: string;
  station_label: string;
  camp_start: string;
  camp_end: string;
}

export interface OrganizerEligibleVolunteerItem {
  user_id: string;
  full_name: string;
  experience_summary: string;
  availability: string;
  active_assignments_count: number;
}

export interface OrganizerVolunteerAssignmentItem {
  assignment_id: string;
  camp_id: string;
  camp_title: string;
  volunteer_user_id: string;
  volunteer_name: string;
  availability: string;
  station_role: string;
  camp_start: string;
  camp_end: string;
}

export interface OrganizerRegistrationItem {
  registration_id: string;
  registration_code: string;
  camp_id: string;
  camp_title: string;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  status: RegistrationStatus;
  registered_at: string;
  appointment_id: string | null;
  appointment_status: AppointmentStatus | null;
  attendance_status: AttendanceStatus | null;
  attendance_marked_at: string | null;
  marked_by_name: string | null;
}

export interface OrganizerCampDetail {
  camp: OrganizerCampItem;
  doctors: OrganizerDoctorAssignmentItem[];
  volunteers: OrganizerVolunteerAssignmentItem[];
  registrations: OrganizerRegistrationItem[];
}

export interface OrganizerScheduleItem {
  camp_id: string;
  camp_title: string;
  location_name: string;
  city: string;
  start_datetime: string;
  end_datetime: string;
  status: CampStatus;
  registered_count: number;
  max_capacity: number;
  doctors: string[];
  volunteers: string[];
  upcoming_appointments: number;
}

export interface OrganizerCampMetricPoint {
  camp_title: string;
  registrations: number;
  attended: number;
  capacity: number;
  utilization_percent: number;
}

export interface OrganizerCountPoint {
  name: string;
  count: number;
}

export interface OrganizerTrendPoint {
  date: string;
  count: number;
}

export interface OrganizerAnalytics {
  range_days: number;
  total_registrations: number;
  total_attended: number;
  attendance_rate_percent: number;
  camp_metrics: OrganizerCampMetricPoint[];
  camp_status_breakdown: OrganizerCountPoint[];
  attendance_breakdown: OrganizerCountPoint[];
  registration_trends: OrganizerTrendPoint[];
  doctor_participation: OrganizerCountPoint[];
  volunteer_participation: OrganizerCountPoint[];
}

export interface OrganizerProfile {
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  organization_name: string;
  organization_type: string | null;
  organization_description: string | null;
  registration_reference: string | null;
  address_line: string | null;
  city: string | null;
  contact_email: string | null;
  approval_status: ApprovalStatus;
  approved_at: string | null;
  is_email_verified: boolean;
  profile_completion_percent: number;
}

export interface OrganizerOverview {
  organizer_name: string;
  organization_name: string;
  organization_type: string | null;
  approval_status: ApprovalStatus;
  profile_completion_percent: number;
  total_camps: number;
  upcoming_camps: number;
  ongoing_camps: number;
  completed_camps: number;
  total_registrations: number;
  pending_registrations: number;
  assigned_doctors: number;
  assigned_volunteers: number;
  unread_notifications: number;
  upcoming_camp_list: OrganizerCampItem[];
  active_camps: OrganizerCampItem[];
  recent_registrations: OrganizerRegistrationItem[];
  recent_doctor_assignments: OrganizerDoctorAssignmentItem[];
  recent_volunteer_assignments: OrganizerVolunteerAssignmentItem[];
}
