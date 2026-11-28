import type { CampStatus } from "@/types/auth";
import type { RegistrationStatus } from "@/types/patient";

export type VolunteerAssignmentStatus =
  "ASSIGNED" | "CHECKED_IN" | "CHECKED_OUT" | "COMPLETED" | "CANCELLED";

export type VolunteerTaskStatus =
  "PENDING" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED" | "CANCELLED";

export type VolunteerTaskPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface VolunteerAssignmentItem {
  assignment_id: string;
  camp_id: string;
  camp_title: string;
  camp_description: string;
  camp_status: CampStatus;
  camp_start: string;
  camp_end: string;
  location_name: string;
  address_line: string;
  city: string;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  accessibility_info: string | null;
  organizer_name: string | null;
  organizer_contact: string | null;
  station_role: string;
  reporting_time: string;
  reporting_instructions: string | null;
  assignment_status: VolunteerAssignmentStatus;
  checked_in_at: string | null;
  checked_out_at: string | null;
  registered_count: number;
  max_capacity: number;
}

export interface VolunteerTaskItem {
  id: string;
  camp_id: string;
  camp_title: string;
  assignment_id: string | null;
  title: string;
  description: string;
  category: string;
  priority: VolunteerTaskPriority;
  status: VolunteerTaskStatus;
  due_at: string | null;
  completed_at: string | null;
  issue_note: string | null;
  created_at: string;
}

export interface VolunteerAssistedRegistrationItem {
  registration_id: string;
  registration_code: string;
  camp_id: string;
  camp_title: string;
  patient_name: string;
  patient_code: string;
  status: RegistrationStatus;
  registered_at: string;
}

export interface VolunteerActivityItem {
  id: string;
  action: string;
  detail: string | null;
  created_at: string;
}

export interface VolunteerStatusCount {
  status: string;
  count: number;
}

export interface VolunteerOverview {
  volunteer_name: string;
  availability: string;
  assigned_camps: number;
  upcoming_assignments: number;
  active_assignments: number;
  completed_assignments: number;
  pending_tasks: number;
  completed_tasks: number;
  unread_notifications: number;
  next_assignment: VolunteerAssignmentItem | null;
  upcoming_schedule: VolunteerAssignmentItem[];
  active_tasks: VolunteerTaskItem[];
  recent_activity: VolunteerActivityItem[];
  assignment_status_breakdown: VolunteerStatusCount[];
}

export interface VolunteerProfile {
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  emergency_contact: string | null;
  experience_summary: string;
  availability: string;
  skills: string[];
  languages_spoken: string[];
  interests: string[];
  is_email_verified: boolean;
  assigned_camps_count: number;
}
