export type CampPassStatus = "ACTIVE" | "USED" | "REVOKED" | "EXPIRED";

export type CampQueueStatus =
  "REGISTERED" | "CHECKED_IN" | "WAITING" | "IN_SERVICE" | "COMPLETED" | "CANCELLED";

export type RegistrationStatus = "REGISTERED" | "CANCELLED" | "ATTENDED";

export type CheckinAuditAction =
  | "PASS_ISSUED"
  | "PASS_REGENERATED"
  | "PASS_REVOKED"
  | "CHECKED_IN"
  | "MANUAL_CHECKIN"
  | "SCAN_REJECTED"
  | "QUEUE_UPDATED"
  | "ATTENDANCE_CORRECTED";

export interface PatientDigitalPassResponse {
  pass_id: string;
  registration_id: string;
  camp_id: string;
  pass_code: string;
  qr_payload: string | null;
  status: CampPassStatus;
  expires_at: string;
  revoked_at: string | null;
  used_at: string | null;
  created_at: string;
  camp_title: string;
  camp_start: string;
  camp_end: string;
  reporting_time: string;
  location_name: string;
  address_line: string;
  city: string;
  registration_code: string;
  registration_status: RegistrationStatus;
  queue_number: string | null;
  queue_status: CampQueueStatus;
  checked_in_at: string | null;
  entry_instructions: string;
}

export interface CampCheckinConfirmation {
  registration_id: string;
  registration_code: string;
  pass_code: string | null;
  camp_id: string;
  camp_title: string;
  patient_display_name: string;
  patient_code: string | null;
  registration_status: RegistrationStatus;
  queue_number: string | null;
  queue_status: CampQueueStatus;
  checked_in_at: string | null;
  event_id: string | null;
  method: string | null;
}

export interface CampCheckinValidationResponse {
  valid: boolean;
  code: string;
  message: string;
  confirmation: CampCheckinConfirmation | null;
}

export interface CampCheckinScanResponse {
  status: "CHECKED_IN";
  message: string;
  confirmation: CampCheckinConfirmation;
}

export interface ManualLookupResponse {
  eligible_for_checkin: boolean;
  reason: string;
  confirmation: CampCheckinConfirmation;
}

export interface CheckinCampChoiceItem {
  id: string;
  title: string;
  location_name: string;
  city: string;
  start_datetime: string;
  end_datetime: string;
  lifecycle_state: string;
  registered_count: number;
  checked_in_count: number;
}

export interface CheckinRecordItem {
  registration_id: string;
  event_id: string | null;
  registration_code: string;
  patient_display_name: string;
  patient_code: string | null;
  registration_status: RegistrationStatus;
  queue_number: string | null;
  queue_status: CampQueueStatus;
  checked_in_at: string | null;
  checked_in_by_name: string | null;
  method: string | null;
  pass_status: CampPassStatus | null;
}

export interface StaffCheckinActivityItem {
  staff_user_id: string | null;
  staff_name: string;
  checkins_processed: number;
  last_checkin_at: string;
}

export interface CampCheckinOverviewResponse {
  camp_id: string;
  camp_title: string;
  location_name: string;
  city: string;
  total_registered: number;
  checked_in_count: number;
  not_arrived_count: number;
  cancelled_count: number;
  waiting_count: number;
  in_service_count: number;
  completed_queue_count: number;
  checkin_progress_percent: number;
  recent_checkins: CheckinRecordItem[];
  staff_activity: StaffCheckinActivityItem[];
}

export interface CheckinAuditItem {
  id: string;
  camp_id: string | null;
  registration_id: string | null;
  actor_user_id: string | null;
  actor_name: string | null;
  action: CheckinAuditAction;
  outcome: string;
  detail: string | null;
  created_at: string;
}
