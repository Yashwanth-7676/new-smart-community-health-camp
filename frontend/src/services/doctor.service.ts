import { APP_META } from "@/constants/theme";
import { apiRequest, getAccessToken } from "@/services/api-client";
import type {
  AppointmentStatus,
  AttendanceStatus,
  NotificationCategory,
  NotificationListResponse,
  PaginatedResponse,
} from "@/types/auth";
import type {
  AvailabilityState,
  DoctorAppointmentItem,
  DoctorAvailabilitySlotItem,
  DoctorCampDetail,
  DoctorCampSummary,
  DoctorConsultationItem,
  DoctorMedicalRecordItem,
  DoctorOverview,
  DoctorPatientSummary,
  DoctorPatientWorkspace,
  DoctorPrescriptionItem,
  DoctorPrescriptionMedicationInput,
  DoctorProfile,
} from "@/types/doctor";
import type { ConsultationStatus } from "@/types/patient";

export async function fetchDoctorOverview(): Promise<DoctorOverview> {
  return apiRequest<DoctorOverview>("/doctor/overview", { cache: "no-store" });
}

export async function fetchDoctorAppointments(params: {
  search?: string;
  status_filter?: AppointmentStatus | "";
  date_filter?: string;
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<DoctorAppointmentItem>> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.status_filter) qs.set("status_filter", params.status_filter);
  if (params.date_filter) qs.set("date_filter", params.date_filter);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 12));
  return apiRequest<PaginatedResponse<DoctorAppointmentItem>>(
    `/doctor/appointments?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function updateDoctorAppointment(
  appointmentId: string,
  payload: {
    action:
      "CONFIRM_ATTENDANCE" | "START_CONSULTATION" | "COMPLETE" | "CANCEL" | "RESCHEDULE";
    attendance_status?: AttendanceStatus;
    new_slot_start?: string;
    notes?: string;
  }
): Promise<DoctorAppointmentItem> {
  return apiRequest<DoctorAppointmentItem>(`/doctor/appointments/${appointmentId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchDoctorPatients(search = ""): Promise<DoctorPatientSummary[]> {
  const qs = search ? `?search=${encodeURIComponent(search)}` : "";
  return apiRequest<DoctorPatientSummary[]>(`/doctor/patients${qs}`, {
    cache: "no-store",
  });
}

export async function fetchDoctorPatientWorkspace(
  patientId: string
): Promise<DoctorPatientWorkspace> {
  return apiRequest<DoctorPatientWorkspace>(`/doctor/patients/${patientId}`, {
    cache: "no-store",
  });
}

export async function fetchDoctorConsultations(params?: {
  status_filter?: ConsultationStatus | "";
  patient_user_id?: string;
}): Promise<DoctorConsultationItem[]> {
  const qs = new URLSearchParams();
  if (params?.status_filter) qs.set("status_filter", params.status_filter);
  if (params?.patient_user_id) qs.set("patient_user_id", params.patient_user_id);
  const query = qs.toString();
  return apiRequest<DoctorConsultationItem[]>(
    `/doctor/consultations${query ? `?${query}` : ""}`,
    { cache: "no-store" }
  );
}

export async function createDoctorConsultation(payload: {
  patient_user_id: string;
  camp_id?: string | null;
  appointment_id?: string | null;
  chief_complaint?: string;
  observations?: string;
  diagnosis?: string;
  treatment_notes?: string;
  follow_up_instructions?: string;
  follow_up_date?: string | null;
  status?: "SCHEDULED" | "IN_PROGRESS";
}): Promise<DoctorConsultationItem> {
  return apiRequest<DoctorConsultationItem>("/doctor/consultations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateDoctorConsultation(
  consultationId: string,
  payload: {
    chief_complaint?: string;
    observations?: string;
    diagnosis?: string;
    treatment_notes?: string;
    follow_up_instructions?: string;
    follow_up_date?: string | null;
    status?: ConsultationStatus;
    confirm_completion?: boolean;
  }
): Promise<DoctorConsultationItem> {
  return apiRequest<DoctorConsultationItem>(`/doctor/consultations/${consultationId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchDoctorPrescriptions(
  patientUserId?: string
): Promise<DoctorPrescriptionItem[]> {
  const qs = patientUserId ? `?patient_user_id=${encodeURIComponent(patientUserId)}` : "";
  return apiRequest<DoctorPrescriptionItem[]>(`/doctor/prescriptions${qs}`, {
    cache: "no-store",
  });
}

export async function createDoctorPrescription(payload: {
  patient_user_id: string;
  consultation_id?: string | null;
  camp_id?: string | null;
  general_instructions?: string;
  items: DoctorPrescriptionMedicationInput[];
}): Promise<DoctorPrescriptionItem> {
  return apiRequest<DoctorPrescriptionItem>("/doctor/prescriptions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchDoctorMedicalRecords(params?: {
  search?: string;
  patient_user_id?: string;
}): Promise<DoctorMedicalRecordItem[]> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.patient_user_id) qs.set("patient_user_id", params.patient_user_id);
  const query = qs.toString();
  return apiRequest<DoctorMedicalRecordItem[]>(
    `/doctor/medical-records${query ? `?${query}` : ""}`,
    { cache: "no-store" }
  );
}

export async function createDoctorMedicalRecord(payload: {
  patient_user_id: string;
  camp_id?: string | null;
  consultation_id?: string | null;
  record_type: string;
  title: string;
  summary: string;
  observations?: string;
  diagnosis?: string;
  follow_up_instructions?: string;
  document_name?: string;
}): Promise<DoctorMedicalRecordItem> {
  return apiRequest<DoctorMedicalRecordItem>("/doctor/medical-records", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function amendDoctorMedicalRecord(
  recordId: string,
  payload: {
    title?: string;
    summary?: string;
    observations?: string;
    diagnosis?: string;
    follow_up_instructions?: string;
    amendment_reason: string;
  }
): Promise<DoctorMedicalRecordItem> {
  return apiRequest<DoctorMedicalRecordItem>(`/doctor/medical-records/${recordId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function downloadProtectedDoctorFile(
  path: string,
  fallbackFilename: string
): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(`${APP_META.apiBaseUrl}${path}`, {
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fallbackFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function fetchDoctorCamps(): Promise<DoctorCampSummary[]> {
  return apiRequest<DoctorCampSummary[]>("/doctor/camps", { cache: "no-store" });
}

export async function fetchDoctorCampDetail(campId: string): Promise<DoctorCampDetail> {
  return apiRequest<DoctorCampDetail>(`/doctor/camps/${campId}`, { cache: "no-store" });
}

export async function fetchDoctorAvailability(): Promise<DoctorAvailabilitySlotItem[]> {
  return apiRequest<DoctorAvailabilitySlotItem[]>("/doctor/availability", {
    cache: "no-store",
  });
}

export async function createDoctorAvailability(payload: {
  camp_id?: string | null;
  slot_start: string;
  slot_end: string;
  max_appointments: number;
  notes?: string;
}): Promise<DoctorAvailabilitySlotItem> {
  return apiRequest<DoctorAvailabilitySlotItem>("/doctor/availability", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateDoctorAvailability(
  slotId: string,
  payload: { is_active?: boolean; max_appointments?: number; notes?: string }
): Promise<DoctorAvailabilitySlotItem> {
  return apiRequest<DoctorAvailabilitySlotItem>(`/doctor/availability/${slotId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteDoctorAvailability(
  slotId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/doctor/availability/${slotId}`, {
    method: "DELETE",
  });
}

export async function fetchDoctorNotifications(
  category?: NotificationCategory | ""
): Promise<NotificationListResponse> {
  const qs = category ? `?category=${category}` : "";
  return apiRequest<NotificationListResponse>(`/doctor/notifications${qs}`, {
    cache: "no-store",
  });
}

export async function markDoctorNotificationRead(
  notificationId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/doctor/notifications/${notificationId}/read`, {
    method: "POST",
  });
}

export async function markAllDoctorNotificationsRead(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/doctor/notifications/read-all", {
    method: "POST",
  });
}

export async function fetchDoctorProfile(): Promise<DoctorProfile> {
  return apiRequest<DoctorProfile>("/doctor/profile", { cache: "no-store" });
}

export async function updateDoctorProfile(payload: {
  full_name: string;
  phone?: string;
  qualifications: string;
  specialization: string;
  years_experience?: number | null;
  bio?: string;
  availability_status: AvailabilityState;
}): Promise<DoctorProfile> {
  return apiRequest<DoctorProfile>("/doctor/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
