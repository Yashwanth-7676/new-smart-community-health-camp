import { APP_META } from "@/constants/theme";
import { apiRequest, getAccessToken } from "@/services/api-client";
import type {
  AttendanceStatus,
  CampStatus,
  NotificationCategory,
  NotificationListResponse,
  PaginatedResponse,
} from "@/types/auth";
import type {
  OrganizerAnalytics,
  OrganizerCampDetail,
  OrganizerCampItem,
  OrganizerDoctorAssignmentItem,
  OrganizerEligibleDoctorItem,
  OrganizerEligibleVolunteerItem,
  OrganizerLocationItem,
  OrganizerOverview,
  OrganizerProfile,
  OrganizerRegistrationItem,
  OrganizerScheduleItem,
  OrganizerVolunteerAssignmentItem,
} from "@/types/organizer";
import type { RegistrationStatus } from "@/types/patient";

export async function fetchOrganizerOverview(): Promise<OrganizerOverview> {
  return apiRequest<OrganizerOverview>("/organizer/overview", { cache: "no-store" });
}

export async function fetchOrganizerLocations(): Promise<OrganizerLocationItem[]> {
  return apiRequest<OrganizerLocationItem[]>("/organizer/locations", {
    cache: "no-store",
  });
}

export async function createOrganizerLocation(payload: {
  name: string;
  address_line: string;
  city: string;
  state?: string;
  postal_code?: string;
  country?: string;
  latitude?: number | null;
  longitude?: number | null;
  venue_capacity?: number | null;
  accessibility_info?: string;
  max_stations: number;
}): Promise<OrganizerLocationItem> {
  return apiRequest<OrganizerLocationItem>("/organizer/locations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchOrganizerCamps(params: {
  search?: string;
  status_filter?: CampStatus | "";
  date_from?: string;
  sort_by?: string;
  sort_dir?: string;
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<OrganizerCampItem>> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.status_filter) qs.set("status_filter", params.status_filter);
  if (params.date_from) qs.set("date_from", params.date_from);
  if (params.sort_by) qs.set("sort_by", params.sort_by);
  if (params.sort_dir) qs.set("sort_dir", params.sort_dir);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 10));
  return apiRequest<PaginatedResponse<OrganizerCampItem>>(
    `/organizer/camps?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function createOrganizerCamp(payload: {
  title: string;
  description?: string;
  location_id: string;
  specialties?: string[];
  start_datetime: string;
  end_datetime: string;
  registration_deadline?: string | null;
  contact_info?: string;
  max_capacity: number;
  status: "UPCOMING" | "ONGOING";
  doctor_user_ids?: string[];
  volunteer_user_ids?: string[];
}): Promise<OrganizerCampItem> {
  return apiRequest<OrganizerCampItem>("/organizer/camps", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchOrganizerCampDetail(
  campId: string
): Promise<OrganizerCampDetail> {
  return apiRequest<OrganizerCampDetail>(`/organizer/camps/${campId}`, {
    cache: "no-store",
  });
}

export async function updateOrganizerCamp(
  campId: string,
  payload: {
    title?: string;
    description?: string;
    location_id?: string;
    specialties?: string[];
    start_datetime?: string;
    end_datetime?: string;
    registration_deadline?: string | null;
    contact_info?: string;
    max_capacity?: number;
    status?: CampStatus;
  }
): Promise<OrganizerCampItem> {
  return apiRequest<OrganizerCampItem>(`/organizer/camps/${campId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function sendOrganizerCampAnnouncement(
  campId: string,
  payload: { title: string; message: string }
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/organizer/camps/${campId}/announcements`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchEligibleDoctors(
  search = ""
): Promise<OrganizerEligibleDoctorItem[]> {
  const qs = search ? `?search=${encodeURIComponent(search)}` : "";
  return apiRequest<OrganizerEligibleDoctorItem[]>(`/organizer/doctors${qs}`, {
    cache: "no-store",
  });
}

export async function fetchCampDoctors(
  campId: string
): Promise<OrganizerDoctorAssignmentItem[]> {
  return apiRequest<OrganizerDoctorAssignmentItem[]>(
    `/organizer/camps/${campId}/doctors`,
    { cache: "no-store" }
  );
}

export async function assignDoctorToCamp(
  campId: string,
  payload: { doctor_user_id: string; station_label: string }
): Promise<OrganizerDoctorAssignmentItem[]> {
  return apiRequest<OrganizerDoctorAssignmentItem[]>(
    `/organizer/camps/${campId}/doctors`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function removeDoctorFromCamp(
  campId: string,
  doctorId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(
    `/organizer/camps/${campId}/doctors/${doctorId}`,
    { method: "DELETE" }
  );
}

export async function fetchEligibleVolunteers(
  search = ""
): Promise<OrganizerEligibleVolunteerItem[]> {
  const qs = search ? `?search=${encodeURIComponent(search)}` : "";
  return apiRequest<OrganizerEligibleVolunteerItem[]>(`/organizer/volunteers${qs}`, {
    cache: "no-store",
  });
}

export async function fetchCampVolunteers(
  campId: string
): Promise<OrganizerVolunteerAssignmentItem[]> {
  return apiRequest<OrganizerVolunteerAssignmentItem[]>(
    `/organizer/camps/${campId}/volunteers`,
    { cache: "no-store" }
  );
}

export async function assignVolunteerToCamp(
  campId: string,
  payload: { volunteer_user_id: string; station_role: string }
): Promise<OrganizerVolunteerAssignmentItem[]> {
  return apiRequest<OrganizerVolunteerAssignmentItem[]>(
    `/organizer/camps/${campId}/volunteers`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function updateCampVolunteerRole(
  campId: string,
  volunteerId: string,
  station_role: string
): Promise<OrganizerVolunteerAssignmentItem[]> {
  return apiRequest<OrganizerVolunteerAssignmentItem[]>(
    `/organizer/camps/${campId}/volunteers/${volunteerId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ station_role }),
    }
  );
}

export async function removeVolunteerFromCamp(
  campId: string,
  volunteerId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(
    `/organizer/camps/${campId}/volunteers/${volunteerId}`,
    { method: "DELETE" }
  );
}

export async function fetchOrganizerRegistrations(params: {
  camp_id?: string;
  status_filter?: RegistrationStatus | "";
  search?: string;
  date_from?: string;
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<OrganizerRegistrationItem>> {
  const qs = new URLSearchParams();
  if (params.camp_id) qs.set("camp_id", params.camp_id);
  if (params.status_filter) qs.set("status_filter", params.status_filter);
  if (params.search) qs.set("search", params.search);
  if (params.date_from) qs.set("date_from", params.date_from);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 12));
  return apiRequest<PaginatedResponse<OrganizerRegistrationItem>>(
    `/organizer/registrations?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function updateOrganizerRegistrationStatus(
  registrationId: string,
  status: RegistrationStatus
): Promise<OrganizerRegistrationItem> {
  return apiRequest<OrganizerRegistrationItem>(
    `/organizer/registrations/${registrationId}`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }
  );
}

export async function markOrganizerAttendance(
  registrationId: string,
  payload: {
    registration_status: "ATTENDED" | "REGISTERED" | "CANCELLED";
    appointment_attendance?: AttendanceStatus;
  }
): Promise<OrganizerRegistrationItem> {
  return apiRequest<OrganizerRegistrationItem>(
    `/organizer/attendance/${registrationId}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export async function exportCampRegistrationsCsv(campId: string): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(
    `${APP_META.apiBaseUrl}/organizer/camps/${campId}/registrations/export`,
    {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    throw new Error(`Export failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `camp-${campId.slice(0, 8)}-registrations.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function fetchOrganizerSchedule(
  dateFrom?: string
): Promise<OrganizerScheduleItem[]> {
  const qs = dateFrom ? `?date_from=${encodeURIComponent(dateFrom)}` : "";
  return apiRequest<OrganizerScheduleItem[]>(`/organizer/schedule${qs}`, {
    cache: "no-store",
  });
}

export async function fetchOrganizerAnalytics(params?: {
  range_days?: number;
  camp_id?: string;
}): Promise<OrganizerAnalytics> {
  const qs = new URLSearchParams();
  if (params?.range_days) qs.set("range_days", String(params.range_days));
  if (params?.camp_id) qs.set("camp_id", params.camp_id);
  const query = qs.toString();
  return apiRequest<OrganizerAnalytics>(
    `/organizer/analytics${query ? `?${query}` : ""}`,
    { cache: "no-store" }
  );
}

export async function fetchOrganizerNotifications(
  category?: NotificationCategory | ""
): Promise<NotificationListResponse> {
  const qs = category ? `?category=${category}` : "";
  return apiRequest<NotificationListResponse>(`/organizer/notifications${qs}`, {
    cache: "no-store",
  });
}

export async function markOrganizerNotificationRead(
  notificationId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(
    `/organizer/notifications/${notificationId}/read`,
    { method: "POST" }
  );
}

export async function markAllOrganizerNotificationsRead(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/organizer/notifications/read-all", {
    method: "POST",
  });
}

export async function fetchOrganizerProfile(): Promise<OrganizerProfile> {
  return apiRequest<OrganizerProfile>("/organizer/profile", { cache: "no-store" });
}

export async function updateOrganizerProfile(payload: {
  full_name: string;
  phone?: string;
  organization_name: string;
  organization_type?: string;
  organization_description?: string;
  registration_reference?: string;
  address_line?: string;
  city?: string;
  contact_email?: string;
}): Promise<OrganizerProfile> {
  return apiRequest<OrganizerProfile>("/organizer/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
