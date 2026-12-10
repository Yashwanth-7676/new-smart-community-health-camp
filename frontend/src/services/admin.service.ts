import { apiRequest } from "@/services/api-client";
import type {
  AccountStatus,
  AdminDoctorItem,
  AdminOrganizerItem,
  AdminOverview,
  AdminPasswordResetResponse,
  AdminPatientItem,
  AdminUserSummary,
  AdminVolunteerItem,
  AnalyticsResponse,
  AppointmentOverviewResponse,
  AppointmentStatus,
  ApprovalStatus,
  AttendanceStatus,
  AuditLogItem,
  AuthUser,
  CampLocationItem,
  CampRegistrationItem,
  CampStatus,
  GlobalSearchResponse,
  HealthCampDetail,
  HealthCampItem,
  NotificationCategory,
  NotificationListResponse,
  PaginatedResponse,
  PendingDoctorItem,
  PendingOrganizerItem,
  PlatformSettingItem,
} from "@/types/auth";

export async function fetchAdminOverview(): Promise<AdminOverview> {
  return apiRequest<AdminOverview>("/admin/overview", { cache: "no-store" });
}

export async function searchAdminGlobal(q: string): Promise<GlobalSearchResponse> {
  return apiRequest<GlobalSearchResponse>(`/admin/search?q=${encodeURIComponent(q)}`, {
    cache: "no-store",
  });
}

export async function fetchAdminUsers(): Promise<AdminUserSummary[]> {
  return apiRequest<AdminUserSummary[]>("/admin/users", { cache: "no-store" });
}

export async function fetchAdminPatients(params: {
  search?: string;
  status_filter?: AccountStatus | "";
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<AdminPatientItem>> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.status_filter) qs.set("status_filter", params.status_filter);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 10));
  return apiRequest<PaginatedResponse<AdminPatientItem>>(
    `/admin/patients?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function fetchAdminDoctors(params: {
  search?: string;
  verification_status?: ApprovalStatus | "";
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<AdminDoctorItem>> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.verification_status)
    qs.set("verification_status", params.verification_status);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 10));
  return apiRequest<PaginatedResponse<AdminDoctorItem>>(
    `/admin/doctors?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function fetchAdminOrganizers(params: {
  search?: string;
  approval_status?: ApprovalStatus | "";
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<AdminOrganizerItem>> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.approval_status) qs.set("approval_status", params.approval_status);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 10));
  return apiRequest<PaginatedResponse<AdminOrganizerItem>>(
    `/admin/organizers?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function fetchAdminVolunteers(params: {
  search?: string;
  status_filter?: AccountStatus | "";
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<AdminVolunteerItem>> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.status_filter) qs.set("status_filter", params.status_filter);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 10));
  return apiRequest<PaginatedResponse<AdminVolunteerItem>>(
    `/admin/volunteers?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function updateAdminUserStatus(
  userId: string,
  accountStatus: AccountStatus
): Promise<AdminUserSummary> {
  return apiRequest<AdminUserSummary>(`/admin/users/${userId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ account_status: accountStatus }),
  });
}

export async function resetPatientPasswordByAdmin(
  userId: string
): Promise<AdminPasswordResetResponse> {
  return apiRequest<AdminPasswordResetResponse>(`/admin/users/${userId}/reset-password`, {
    method: "POST",
  });
}

export async function fetchPendingDoctors(): Promise<PendingDoctorItem[]> {
  return apiRequest<PendingDoctorItem[]>("/admin/doctors/pending", {
    cache: "no-store",
  });
}

export async function decideDoctorVerification(
  doctorUserId: string,
  decision: ApprovalStatus,
  notes?: string
): Promise<AuthUser> {
  return apiRequest<AuthUser>(`/admin/doctors/${doctorUserId}/verify`, {
    method: "PATCH",
    body: JSON.stringify({ decision, notes }),
  });
}

export async function fetchPendingOrganizers(): Promise<PendingOrganizerItem[]> {
  return apiRequest<PendingOrganizerItem[]>("/admin/organizers/pending", {
    cache: "no-store",
  });
}

export async function decideOrganizerApproval(
  organizerUserId: string,
  decision: ApprovalStatus,
  notes?: string
): Promise<AuthUser> {
  return apiRequest<AuthUser>(`/admin/organizers/${organizerUserId}/approve`, {
    method: "PATCH",
    body: JSON.stringify({ decision, notes }),
  });
}

export async function fetchCampLocations(): Promise<CampLocationItem[]> {
  return apiRequest<CampLocationItem[]>("/admin/locations", { cache: "no-store" });
}

export async function createCampLocation(payload: {
  name: string;
  address_line: string;
  city: string;
  state?: string;
  max_stations: number;
}): Promise<CampLocationItem> {
  return apiRequest<CampLocationItem>("/admin/locations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminCamps(params: {
  search?: string;
  status_filter?: CampStatus | "";
  sort_by?: "start_datetime" | "created_at" | "title" | "max_capacity";
  sort_dir?: "asc" | "desc";
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<HealthCampItem>> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.status_filter) qs.set("status_filter", params.status_filter);
  if (params.sort_by) qs.set("sort_by", params.sort_by);
  if (params.sort_dir) qs.set("sort_dir", params.sort_dir);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 10));
  return apiRequest<PaginatedResponse<HealthCampItem>>(`/admin/camps?${qs.toString()}`, {
    cache: "no-store",
  });
}

export async function createAdminCamp(payload: {
  title: string;
  description?: string;
  location_id: string;
  specialties?: string[];
  start_datetime: string;
  end_datetime: string;
  max_capacity: number;
  status: CampStatus;
  doctor_user_ids?: string[];
  volunteer_user_ids?: string[];
}): Promise<HealthCampItem> {
  return apiRequest<HealthCampItem>("/admin/camps", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateAdminCamp(
  campId: string,
  payload: Partial<{
    title: string;
    description: string;
    location_id: string;
    specialties: string[];
    start_datetime: string;
    end_datetime: string;
    max_capacity: number;
    status: CampStatus;
  }>
): Promise<HealthCampItem> {
  return apiRequest<HealthCampItem>(`/admin/camps/${campId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchCampDetail(campId: string): Promise<HealthCampDetail> {
  return apiRequest<HealthCampDetail>(`/admin/camps/${campId}`, {
    cache: "no-store",
  });
}

export async function fetchCampRegistrations(
  campId: string
): Promise<CampRegistrationItem[]> {
  return apiRequest<CampRegistrationItem[]>(`/admin/camps/${campId}/registrations`, {
    cache: "no-store",
  });
}

export async function fetchAdminAppointments(params: {
  search?: string;
  status_filter?: AppointmentStatus | "";
  date_from?: string;
  date_to?: string;
  page?: number;
  page_size?: number;
}): Promise<AppointmentOverviewResponse> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.status_filter) qs.set("status_filter", params.status_filter);
  if (params.date_from) qs.set("date_from", params.date_from);
  if (params.date_to) qs.set("date_to", params.date_to);
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 10));
  return apiRequest<AppointmentOverviewResponse>(`/admin/appointments?${qs.toString()}`, {
    cache: "no-store",
  });
}

export async function updateAdminAppointment(
  appointmentId: string,
  payload: { status?: AppointmentStatus; attendance_status?: AttendanceStatus }
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/admin/appointments/${appointmentId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminAnalytics(days = 30): Promise<AnalyticsResponse> {
  return apiRequest<AnalyticsResponse>(`/admin/analytics?days=${days}`, {
    cache: "no-store",
  });
}

export async function fetchAdminNotifications(
  category?: NotificationCategory | ""
): Promise<NotificationListResponse> {
  const qs = category ? `?category=${category}` : "";
  return apiRequest<NotificationListResponse>(`/admin/notifications${qs}`, {
    cache: "no-store",
  });
}

export async function markAdminNotificationRead(
  notificationId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/admin/notifications/${notificationId}/read`, {
    method: "PATCH",
  });
}

export async function markAllAdminNotificationsRead(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/admin/notifications/read-all", {
    method: "POST",
  });
}

export async function fetchAuditLogs(params?: {
  search?: string;
  outcome?: string;
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<AuditLogItem>> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.outcome) qs.set("outcome", params.outcome);
  qs.set("page", String(params?.page ?? 1));
  qs.set("page_size", String(params?.page_size ?? 15));
  return apiRequest<PaginatedResponse<AuditLogItem>>(
    `/admin/audit-logs?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function fetchPlatformSettings(): Promise<PlatformSettingItem[]> {
  return apiRequest<PlatformSettingItem[]>("/admin/settings", {
    cache: "no-store",
  });
}

export async function updatePlatformSettings(
  settings: Record<string, string>
): Promise<PlatformSettingItem[]> {
  return apiRequest<PlatformSettingItem[]>("/admin/settings", {
    method: "PUT",
    body: JSON.stringify({ settings }),
  });
}

export async function provisionAdditionalAdmin(payload: {
  full_name: string;
  email: string;
  password: string;
}): Promise<AdminUserSummary> {
  return apiRequest<AdminUserSummary>("/admin/admins", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
