import { APP_META } from "@/constants/theme";
import { apiRequest, getAccessToken } from "@/services/api-client";
import type {
  AppointmentStatus,
  NotificationCategory,
  NotificationListResponse,
  PaginatedResponse,
} from "@/types/auth";
import type {
  AvailableSlotItem,
  PatientAppointmentItem,
  PatientCampItem,
  PatientHealthHistory,
  PatientMedicalRecordItem,
  PatientOverview,
  PatientPrescriptionItem,
  PatientProfile,
  PatientRegistrationItem,
} from "@/types/patient";

export async function fetchPatientOverview(): Promise<PatientOverview> {
  return apiRequest<PatientOverview>("/patient/overview", { cache: "no-store" });
}

export async function fetchPatientCamps(params: {
  search?: string;
  service?: string;
  date_from?: string;
  available_only?: boolean;
  sort_by?: "date" | "availability";
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<PatientCampItem>> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.service) qs.set("service", params.service);
  if (params.date_from) qs.set("date_from", params.date_from);
  if (params.available_only) qs.set("available_only", "true");
  if (params.sort_by) qs.set("sort_by", params.sort_by);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 9));
  return apiRequest<PaginatedResponse<PatientCampItem>>(
    `/patient/camps?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function fetchPatientCampDetail(campId: string): Promise<PatientCampItem> {
  return apiRequest<PatientCampItem>(`/patient/camps/${campId}`, {
    cache: "no-store",
  });
}

export async function registerForPatientCamp(
  campId: string,
  notes?: string
): Promise<PatientRegistrationItem> {
  return apiRequest<PatientRegistrationItem>(`/patient/camps/${campId}/register`, {
    method: "POST",
    body: JSON.stringify({ notes: notes || undefined }),
  });
}

export async function fetchCampSlots(campId: string): Promise<AvailableSlotItem[]> {
  return apiRequest<AvailableSlotItem[]>(`/patient/camps/${campId}/slots`, {
    cache: "no-store",
  });
}

export async function fetchPatientRegistrations(): Promise<PatientRegistrationItem[]> {
  return apiRequest<PatientRegistrationItem[]>("/patient/registrations", {
    cache: "no-store",
  });
}

export async function cancelPatientRegistration(
  registrationId: string
): Promise<PatientRegistrationItem> {
  return apiRequest<PatientRegistrationItem>(
    `/patient/registrations/${registrationId}/cancel`,
    { method: "POST" }
  );
}

export async function fetchPatientAppointments(
  statusFilter?: AppointmentStatus | ""
): Promise<PatientAppointmentItem[]> {
  const qs = statusFilter ? `?status_filter=${statusFilter}` : "";
  return apiRequest<PatientAppointmentItem[]>(`/patient/appointments${qs}`, {
    cache: "no-store",
  });
}

export async function bookPatientAppointment(payload: {
  camp_id: string;
  doctor_user_id: string;
  slot_start: string;
  reason?: string;
}): Promise<PatientAppointmentItem> {
  return apiRequest<PatientAppointmentItem>("/patient/appointments", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updatePatientAppointment(
  appointmentId: string,
  payload: { action: "CANCEL" | "RESCHEDULE"; new_slot_start?: string }
): Promise<PatientAppointmentItem> {
  return apiRequest<PatientAppointmentItem>(`/patient/appointments/${appointmentId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchPatientMedicalRecords(
  search = ""
): Promise<PatientMedicalRecordItem[]> {
  const qs = search ? `?search=${encodeURIComponent(search)}` : "";
  return apiRequest<PatientMedicalRecordItem[]>(`/patient/medical-records${qs}`, {
    cache: "no-store",
  });
}

export async function downloadProtectedPatientFile(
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

export async function fetchPatientPrescriptions(): Promise<PatientPrescriptionItem[]> {
  return apiRequest<PatientPrescriptionItem[]>("/patient/prescriptions", {
    cache: "no-store",
  });
}

export async function fetchPatientHealthHistory(): Promise<PatientHealthHistory> {
  return apiRequest<PatientHealthHistory>("/patient/history", {
    cache: "no-store",
  });
}

export async function fetchPatientProfile(): Promise<PatientProfile> {
  return apiRequest<PatientProfile>("/patient/profile", { cache: "no-store" });
}

export async function updatePatientProfile(payload: {
  full_name: string;
  phone?: string;
  date_of_birth?: string | null;
  address_line?: string;
  city?: string;
  gender?: string;
  blood_group?: string;
  emergency_contact?: string;
}): Promise<PatientProfile> {
  return apiRequest<PatientProfile>("/patient/profile", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function fetchPatientNotifications(
  category?: NotificationCategory | ""
): Promise<NotificationListResponse> {
  const qs = category ? `?category=${category}` : "";
  return apiRequest<NotificationListResponse>(`/patient/notifications${qs}`, {
    cache: "no-store",
  });
}

export async function markPatientNotificationRead(
  notificationId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(
    `/patient/notifications/${notificationId}/read`,
    { method: "PATCH" }
  );
}

export async function markAllPatientNotificationsRead(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/patient/notifications/read-all", {
    method: "POST",
  });
}
