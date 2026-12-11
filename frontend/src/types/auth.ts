export type UserRole = "ADMIN" | "DOCTOR" | "PATIENT" | "ORGANIZER" | "VOLUNTEER";
export type PublicRegisterRole = Exclude<UserRole, "ADMIN">;

export type AccountStatus =
  "ACTIVE" | "PENDING_VERIFICATION" | "PENDING_APPROVAL" | "SUSPENDED" | "REJECTED";

export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";
export type CampStatus = "UPCOMING" | "ONGOING" | "COMPLETED" | "CANCELLED";
export type CampLifecycleState =
  | "DRAFT"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "SCHEDULED"
  | "REGISTRATION_OPEN"
  | "REGISTRATION_CLOSED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";
export type AppointmentStatus = "UPCOMING" | "COMPLETED" | "CANCELLED";
export type AttendanceStatus =
  "REGISTERED" | "CHECKED_IN" | "ATTENDED" | "MISSED" | "CANCELLED";
export type NotificationCategory =
  | "SYSTEM"
  | "APPROVAL"
  | "CAMP"
  | "APPOINTMENT"
  | "PRESCRIPTION"
  | "SECURITY"
  | "REGISTRATION"
  | "CONSULTATION"
  | "ASSIGNMENT"
  | "ATTENDANCE"
  | "ANNOUNCEMENT";

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface RoleProfileSummary {
  patient_code: string | null;
  city: string | null;
  license_number: string | null;
  specialization: string | null;
  doctor_verification_status: ApprovalStatus | null;
  organization_name: string | null;
  organizer_approval_status: ApprovalStatus | null;
  availability: string | null;
}

export type DemoRole = "PATIENT" | "DOCTOR" | "ORGANIZER" | "VOLUNTEER";

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  account_status: AccountStatus;
  is_email_verified: boolean;
  must_change_password?: boolean;
  is_demo?: boolean;
  dashboard_path: string;
  profile: RoleProfileSummary;
  created_at: string;
}

export interface AuthTokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: AuthUser;
}

export interface RegisterResponse {
  message: string;
  user: AuthUser;
}

export interface RegisterPayload {
  role: PublicRegisterRole;
  full_name: string;
  email: string;
  phone: string;
  password: string;
  confirm_password: string;
  privacy_consent: boolean;
  city?: string;
  gender?: string;
  blood_group?: string;
  license_number?: string;
  qualifications?: string;
  specialization?: string;
  document_reference?: string;
  organization_name?: string;
  organization_type?: string;
  registration_reference?: string;
  experience_summary?: string;
  availability?: string;
}

export interface AdminOverview {
  total_users: number;
  active_users: number;
  total_patients: number;
  verified_doctors: number;
  pending_doctors: number;
  pending_organizers: number;
  active_volunteers: number;
  total_camps: number;
  upcoming_camps: number;
  ongoing_camps: number;
  total_appointments: number;
  unread_notifications: number;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  account_status: AccountStatus;
  is_email_verified: boolean;
  created_at: string;
}

export interface AdminPatientItem {
  user_id: string;
  full_name: string;
  email: string;
  patient_code: string;
  city: string | null;
  account_status: AccountStatus;
  is_email_verified: boolean;
  appointment_count: number;
  created_at: string;
}

export interface AdminDoctorItem {
  user_id: string;
  full_name: string;
  email: string;
  license_number: string;
  qualifications: string;
  specialization: string;
  document_reference: string | null;
  verification_status: ApprovalStatus;
  account_status: AccountStatus;
  assigned_camp_count: number;
  created_at: string;
}

export interface AdminOrganizerItem {
  user_id: string;
  full_name: string;
  email: string;
  organization_name: string;
  organization_type: string | null;
  registration_reference: string | null;
  approval_status: ApprovalStatus;
  account_status: AccountStatus;
  camp_count: number;
  created_at: string;
}

export interface AdminVolunteerItem {
  user_id: string;
  full_name: string;
  email: string;
  availability: string;
  experience_summary: string;
  account_status: AccountStatus;
  assigned_camp_count: number;
  created_at: string;
}

export interface PendingDoctorItem {
  user_id: string;
  full_name: string;
  email: string;
  license_number: string;
  qualifications: string;
  specialization: string;
  document_reference: string | null;
  verification_status: ApprovalStatus;
  created_at: string;
}

export interface PendingOrganizerItem {
  user_id: string;
  full_name: string;
  email: string;
  organization_name: string;
  organization_type: string | null;
  registration_reference: string | null;
  approval_status: ApprovalStatus;
  created_at: string;
}

export interface CampLocationItem {
  id: string;
  name: string;
  address_line: string;
  city: string;
  state: string | null;
  postal_code: string | null;
  max_stations: number;
  created_at: string;
}

export interface HealthCampItem {
  id: string;
  title: string;
  description: string;
  location_id: string;
  location_name: string;
  city: string;
  organizer_name: string | null;
  specialties: string[];
  start_datetime: string;
  end_datetime: string;
  max_capacity: number;
  status: CampStatus;
  assigned_doctors_count: number;
  assigned_volunteers_count: number;
  registrations_count: number;
  created_at: string;
}

export interface HealthCampDetail extends HealthCampItem {
  assigned_doctors: string[];
  assigned_volunteers: string[];
}

export interface CampRegistrationItem {
  appointment_id: string;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  doctor_name: string | null;
  slot_start: string;
  slot_end: string;
  status: AppointmentStatus;
  attendance_status: AttendanceStatus;
}

export interface AppointmentSummaryItem {
  id: string;
  camp_id: string;
  camp_title: string;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  doctor_name: string | null;
  slot_start: string;
  slot_end: string;
  status: AppointmentStatus;
  attendance_status: AttendanceStatus;
  reason: string | null;
}

export interface AppointmentOverviewResponse {
  total_count: number;
  upcoming_count: number;
  completed_count: number;
  cancelled_count: number;
  items: AppointmentSummaryItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface AnalyticsResponse {
  range_days: number;
  registration_trends: { date: string; count: number }[];
  appointment_trends: { date: string; count: number }[];
  camp_status_breakdown: { name: string; count: number }[];
  appointment_status_breakdown: { name: string; count: number }[];
  doctor_participation: { name: string; count: number }[];
  volunteer_participation: { name: string; count: number }[];
}

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationListResponse {
  unread_count: number;
  items: NotificationItem[];
}

export interface AuditLogItem {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  outcome: string;
  ip_address: string | null;
  detail: string | null;
  created_at: string;
}

export interface PlatformSettingItem {
  key: string;
  value: string;
  description: string;
  updated_at: string | null;
}

export interface GlobalSearchResponse {
  query: string;
  hits: {
    kind: string;
    id: string;
    title: string;
    subtitle: string;
    href: string;
  }[];
}

export interface AdminPasswordResetResponse {
  user_id: string;
  email: string;
  full_name: string;
  temporary_password: string;
  must_change_password: boolean;
  message: string;
}
