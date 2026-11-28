import type {
  AppointmentStatus,
  ApprovalStatus,
  AttendanceStatus,
  CampStatus,
} from "@/types/auth";
import type { ConsultationStatus, RegistrationStatus } from "@/types/patient";

export type AvailabilityState = "AVAILABLE" | "IN_CONSULTATION" | "ON_LEAVE";

export interface DoctorDailyMetric {
  date: string;
  appointments: number;
  consultations: number;
}

export interface DoctorCampSummary {
  id: string;
  title: string;
  description: string;
  location_name: string;
  address_line: string;
  city: string;
  specialties: string[];
  start_datetime: string;
  end_datetime: string;
  max_capacity: number;
  registered_count: number;
  assigned_appointments_count: number;
  status: CampStatus;
  station_label: string;
}

export interface DoctorCampRegistrationItem {
  registration_id: string;
  registration_code: string;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  status: RegistrationStatus;
  registered_at: string;
}

export interface DoctorCampVolunteerItem {
  volunteer_user_id: string;
  full_name: string;
  station_role: string;
}

export interface DoctorAppointmentItem {
  id: string;
  camp_id: string;
  camp_title: string;
  location_name: string;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  patient_city: string | null;
  slot_start: string;
  slot_end: string;
  status: AppointmentStatus;
  attendance_status: AttendanceStatus;
  reason: string | null;
  consultation_id: string | null;
  consultation_status: ConsultationStatus | null;
}

export interface DoctorConsultationItem {
  id: string;
  camp_id: string | null;
  camp_title: string | null;
  appointment_id: string | null;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  consulted_at: string;
  completed_at: string | null;
  chief_complaint: string | null;
  observations: string | null;
  diagnosis: string | null;
  treatment_notes: string | null;
  follow_up_instructions: string | null;
  follow_up_date: string | null;
  status: ConsultationStatus;
}

export type PrescriptionStatus = "DRAFT" | "ISSUED" | "AMENDED" | "CANCELLED" | "EXPIRED";

export interface DoctorPrescriptionMedicationInput {
  medication_name: string;
  strength?: string;
  formulation?: string;
  dose_amount?: string;
  dose_unit?: string;
  dosage: string;
  frequency: string;
  duration_days: number;
  quantity?: string;
  route?: string;
  instructions?: string;
  item_notes?: string;
}

export interface DoctorPrescriptionMedicationItem {
  id: string;
  medication_name: string;
  strength?: string | null;
  formulation?: string | null;
  dose_amount?: string | null;
  dose_unit?: string | null;
  dosage: string;
  frequency: string;
  duration_days: number;
  quantity?: string | null;
  route: string | null;
  instructions: string | null;
  item_notes?: string | null;
}

export interface DoctorPrescriptionItem {
  id: string;
  prescription_code: string;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  doctor_user_id: string | null;
  doctor_name: string | null;
  camp_id: string | null;
  camp_title: string | null;
  consultation_id: string | null;
  status?: PrescriptionStatus;
  version_number?: number;
  issued_at: string;
  expires_at?: string | null;
  general_instructions: string | null;
  clinician_notes?: string | null;
  amendment_reason?: string | null;
  amended_at?: string | null;
  cancellation_reason?: string | null;
  cancelled_at?: string | null;
  incomplete_warnings?: string[];
  items: DoctorPrescriptionMedicationItem[];
}

export interface DoctorMedicalRecordItem {
  id: string;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  assigned_doctor_id: string | null;
  doctor_name: string | null;
  camp_id: string | null;
  camp_title: string | null;
  consultation_id: string | null;
  record_type: string;
  title: string;
  summary: string;
  observations: string | null;
  diagnosis: string | null;
  follow_up_instructions: string | null;
  document_name: string | null;
  recorded_at: string;
  can_amend: boolean;
}

export interface DoctorPatientSummary {
  user_id: string;
  patient_code: string;
  full_name: string;
  city: string | null;
  gender: string | null;
  blood_group: string | null;
  date_of_birth: string | null;
  last_appointment_at: string | null;
  total_appointments: number;
  total_consultations: number;
}

export interface DoctorPatientWorkspace {
  user_id: string;
  patient_code: string;
  full_name: string;
  email: string;
  phone: string | null;
  date_of_birth: string | null;
  gender: string | null;
  blood_group: string | null;
  city: string | null;
  appointments: DoctorAppointmentItem[];
  consultations: DoctorConsultationItem[];
  medical_records: DoctorMedicalRecordItem[];
  prescriptions: DoctorPrescriptionItem[];
}

export interface DoctorCampDetail {
  camp: DoctorCampSummary;
  registrations: DoctorCampRegistrationItem[];
  volunteers: DoctorCampVolunteerItem[];
  appointments: DoctorAppointmentItem[];
}

export interface DoctorAvailabilitySlotItem {
  id: string;
  camp_id: string | null;
  camp_title: string | null;
  slot_start: string;
  slot_end: string;
  max_appointments: number;
  booked_count: number;
  is_active: boolean;
  notes: string | null;
}

export interface DoctorProfile {
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  license_number: string;
  qualifications: string;
  specialization: string;
  verification_status: ApprovalStatus;
  verified_at: string | null;
  years_experience: number | null;
  bio: string | null;
  availability_status: string;
  is_email_verified: boolean;
  assigned_camps_count: number;
}

export interface DoctorOverview {
  doctor_name: string;
  specialization: string;
  qualifications: string;
  license_number: string;
  verification_status: ApprovalStatus;
  availability_status: string;
  years_experience: number | null;
  bio: string | null;
  today_appointments: number;
  upcoming_appointments: number;
  completed_consultations: number;
  pending_consultations: number;
  assigned_camps: number;
  total_patients_treated: number;
  unread_notifications: number;
  today_schedule: DoctorAppointmentItem[];
  upcoming_schedule: DoctorAppointmentItem[];
  recent_consultations: DoctorConsultationItem[];
  assigned_camp_summaries: DoctorCampSummary[];
  weekly_activity: DoctorDailyMetric[];
}
