import type { ConsultationStatus } from "@/types/patient";

export type ClinicalDocumentCategory =
  | "LAB_RESULT"
  | "REFERRAL"
  | "IMAGING"
  | "DISCHARGE_SUMMARY"
  | "CONSULTATION_ATTACHMENT"
  | "OTHER";

export type FollowUpStatus = "PENDING" | "SCHEDULED" | "COMPLETED" | "CANCELLED";

export interface VitalSignsCreateInput {
  patient_user_id?: string | null;
  consultation_id?: string | null;
  camp_id?: string | null;
  systolic_bp?: number | null;
  diastolic_bp?: number | null;
  heart_rate_bpm?: number | null;
  temperature_c?: number | null;
  respiratory_rate?: number | null;
  spo2_percent?: number | null;
  height_cm?: number | null;
  weight_kg?: number | null;
  notes?: string | null;
}

export interface VitalSignMeasurementItem {
  id: string;
  patient_user_id: string;
  consultation_id: string | null;
  camp_id: string | null;
  camp_title: string | null;
  recorded_by_user_id: string | null;
  recorded_by_name: string | null;
  systolic_bp: number | null;
  diastolic_bp: number | null;
  heart_rate_bpm: number | null;
  temperature_c: number | null;
  respiratory_rate: number | null;
  spo2_percent: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  bmi: number | null;
  notes: string | null;
  recorded_at: string;
}

export interface ClinicalDocumentItem {
  id: string;
  document_reference: string;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  medical_record_id: string | null;
  consultation_id: string | null;
  camp_id: string | null;
  camp_title: string | null;
  uploaded_by_user_id: string | null;
  uploaded_by_name: string | null;
  category: ClinicalDocumentCategory;
  title: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  sha256_checksum: string;
  notes: string | null;
  created_at: string;
}

export interface FollowUpItem {
  id: string;
  follow_up_reference: string;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  doctor_user_id: string | null;
  doctor_name: string | null;
  consultation_id: string | null;
  camp_id: string | null;
  camp_title: string | null;
  linked_appointment_id: string | null;
  category: string;
  follow_up_date: string;
  instructions: string;
  status: FollowUpStatus;
  reminder_sent_at: string | null;
  created_at: string;
}

export interface MedicalRecordVersionItem {
  id: string;
  medical_record_id: string;
  version_number: number;
  title: string;
  summary: string;
  observations: string | null;
  diagnosis: string | null;
  follow_up_instructions: string | null;
  edited_by_user_id: string | null;
  edited_by_name: string | null;
  amendment_reason: string | null;
  recorded_at: string;
  created_at: string;
}

export interface MedicalRecordVersionedItem {
  id: string;
  record_reference: string | null;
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
  version_number: number;
  is_finalized: boolean;
  amended_at: string | null;
  recorded_at: string;
  can_amend: boolean;
}

export interface PaginatedMedicalRecordsResponse {
  items: MedicalRecordVersionedItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface ConsultationClinicalDraftInput {
  chief_complaint?: string | null;
  history_present_illness?: string | null;
  medical_history?: string | null;
  allergies?: string | null;
  observations?: string | null;
  exam_notes?: string | null;
  assessment?: string | null;
  diagnosis?: string | null;
  treatment_notes?: string | null;
  referral_notes?: string | null;
  follow_up_instructions?: string | null;
  follow_up_date?: string | null;
  status?: "CHECKED_IN" | "IN_PROGRESS" | "DOCUMENTATION_PENDING" | null;
}

export interface ConsultationCompleteInput extends ConsultationClinicalDraftInput {
  confirm_completion: boolean;
  outcome_status: "COMPLETED" | "FOLLOW_UP_NEEDED";
  create_summary_record?: boolean;
  summary_record_title?: string | null;
  follow_up_category?: string | null;
}

export interface StructuredConsultationDetail {
  id: string;
  consultation_reference: string | null;
  camp_id: string | null;
  camp_title: string | null;
  appointment_id: string | null;
  patient_user_id: string;
  patient_name: string;
  patient_code: string;
  doctor_user_id: string | null;
  doctor_name: string | null;
  status: ConsultationStatus;
  consulted_at: string;
  started_at: string | null;
  completed_at: string | null;
  chief_complaint: string | null;
  history_present_illness: string | null;
  medical_history: string | null;
  allergies: string | null;
  observations: string | null;
  exam_notes: string | null;
  assessment: string | null;
  diagnosis: string | null;
  treatment_notes: string | null;
  referral_notes: string | null;
  follow_up_instructions: string | null;
  follow_up_date: string | null;
  latest_vitals: VitalSignMeasurementItem | null;
  vitals_history: VitalSignMeasurementItem[];
  medical_records: MedicalRecordVersionedItem[];
  documents: ClinicalDocumentItem[];
  follow_ups: FollowUpItem[];
}

export type TimelineEventType =
  | "CONSULTATION"
  | "VITAL_SIGNS"
  | "MEDICAL_RECORD"
  | "PRESCRIPTION"
  | "DOCUMENT"
  | "FOLLOW_UP";

export interface TimelineEventItem {
  id: string;
  event_type: TimelineEventType;
  occurred_at: string;
  title: string;
  subtitle: string | null;
  summary: string | null;
  camp_title: string | null;
  doctor_name: string | null;
  reference_code: string | null;
  status: string | null;
  record_id: string | null;
  metadata: Record<string, string | number | null>;
}

export interface PatientMedicalTimelineResponse {
  patient_user_id: string;
  patient_code: string;
  patient_name: string;
  consultations_count: number;
  vitals_count: number;
  records_count: number;
  prescriptions_count: number;
  documents_count: number;
  follow_ups_count: number;
  events: TimelineEventItem[];
  vitals_series: VitalSignMeasurementItem[];
  medical_records: MedicalRecordVersionedItem[];
  documents: ClinicalDocumentItem[];
  follow_ups: FollowUpItem[];
}
