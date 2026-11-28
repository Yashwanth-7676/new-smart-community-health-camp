import type { AppointmentStatus, AttendanceStatus, CampStatus } from "@/types/auth";

export type RegistrationStatus = "REGISTERED" | "CANCELLED" | "ATTENDED";
export type ConsultationStatus =
  | "SCHEDULED"
  | "CHECKED_IN"
  | "IN_PROGRESS"
  | "DOCUMENTATION_PENDING"
  | "COMPLETED"
  | "FOLLOW_UP_NEEDED"
  | "CANCELLED";

export interface PatientOverview {
  patient_code: string;
  full_name: string;
  profile_completion_percent: number;
  upcoming_appointments: number;
  registered_camps: number;
  completed_consultations: number;
  available_prescriptions: number;
  pending_appointment_requests: number;
  unread_notifications: number;
  next_appointment_camp: string | null;
  next_appointment_slot: string | null;
}

export interface PatientCampDoctor {
  doctor_user_id: string;
  full_name: string;
  specialization: string;
}

export interface PatientCampItem {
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
  remaining_spots: number;
  status: CampStatus;
  is_registered: boolean;
  registration_id: string | null;
  assigned_doctors: PatientCampDoctor[];
}

export interface PatientRegistrationItem {
  id: string;
  camp_id: string;
  camp_title: string;
  location_name: string;
  city: string;
  camp_start: string;
  camp_end: string;
  camp_status: CampStatus;
  registration_code: string;
  status: RegistrationStatus;
  registered_at: string;
  can_cancel: boolean;
  queue_number?: string | null;
  queue_status?: string;
  checked_in_at?: string | null;
}

export interface AvailableSlotItem {
  doctor_user_id: string;
  doctor_name: string;
  specialization: string;
  slot_start: string;
  slot_end: string;
}

export interface PatientAppointmentItem {
  id: string;
  camp_id: string;
  camp_title: string;
  location_name: string;
  doctor_user_id: string | null;
  doctor_name: string | null;
  slot_start: string;
  slot_end: string;
  status: AppointmentStatus;
  attendance_status: AttendanceStatus;
  reason: string | null;
  can_cancel: boolean;
}

export interface PatientMedicalRecordItem {
  id: string;
  record_type: string;
  title: string;
  summary: string;
  observations: string | null;
  diagnosis: string | null;
  follow_up_instructions: string | null;
  document_name: string | null;
  doctor_name: string | null;
  camp_title: string | null;
  recorded_at: string;
}

export interface PrescriptionMedicationItem {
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
  route?: string | null;
  instructions: string | null;
}

export interface PatientPrescriptionItem {
  id: string;
  prescription_code: string;
  doctor_name: string | null;
  doctor_specialization?: string | null;
  doctor_license_masked?: string | null;
  camp_title: string | null;
  consultation_id: string | null;
  status?: "DRAFT" | "ISSUED" | "AMENDED" | "CANCELLED" | "EXPIRED";
  version_number?: number;
  issued_at: string;
  expires_at?: string | null;
  general_instructions: string | null;
  amendment_reason?: string | null;
  amended_at?: string | null;
  cancellation_reason?: string | null;
  cancelled_at?: string | null;
  items: PrescriptionMedicationItem[];
}

export interface ConsultationHistoryItem {
  id: string;
  camp_title: string | null;
  doctor_name: string | null;
  consulted_at: string;
  observations: string | null;
  diagnosis: string | null;
  follow_up_instructions: string | null;
  follow_up_date: string | null;
  status: ConsultationStatus;
}

export interface PatientHealthHistory {
  consultations: ConsultationHistoryItem[];
  past_camps: PatientRegistrationItem[];
  upcoming_appointments: PatientAppointmentItem[];
  documents: PatientMedicalRecordItem[];
}

export interface PatientProfile {
  user_id: string;
  patient_code: string;
  full_name: string;
  email: string;
  phone: string | null;
  date_of_birth: string | null;
  address_line: string | null;
  city: string | null;
  gender: string | null;
  blood_group: string | null;
  emergency_contact: string | null;
  profile_completion_percent: number;
  is_email_verified: boolean;
}
