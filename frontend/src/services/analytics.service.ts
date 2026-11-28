import { APP_META } from "@/constants/theme";
import { apiRequest, getAccessToken } from "@/services/api-client";
import type {
  AnalyticsDatePreset,
  AnalyticsFilterOptions,
  AnalyticsReportFormat,
  AnalyticsReportType,
  AppointmentAnalytics,
  AttendanceAnalytics,
  ClinicalOpsAnalytics,
  CommandCenterOverview,
  ComparativeAnalytics,
  CustomReportItem,
  DoctorAnalytics,
  HealthCampAnalytics,
  InsightsResponse,
  OrganizerAnalyticsSummary,
  PaginatedReportsResponse,
  PatientAnalytics,
  ReportScheduleCadence,
  RolePersonalAnalytics,
  ScheduledReportItem,
  ScheduledReportSweepResponse,
  VolunteerAnalytics,
} from "@/types/analytics";

export interface AnalyticsFilterParams {
  preset: AnalyticsDatePreset;
  date_from?: string;
  date_to?: string;
  location_id?: string;
  camp_id?: string;
  organization_id?: string;
  doctor_id?: string;
  registration_status?: string;
  appointment_status?: string;
  camp_a_id?: string;
  camp_b_id?: string;
}

function buildFilterQS(params: AnalyticsFilterParams): string {
  const qs = new URLSearchParams();
  qs.set("preset", params.preset);
  if (params.date_from) qs.set("date_from", params.date_from);
  if (params.date_to) qs.set("date_to", params.date_to);
  if (params.location_id) qs.set("location_id", params.location_id);
  if (params.camp_id) qs.set("camp_id", params.camp_id);
  if (params.organization_id) qs.set("organization_id", params.organization_id);
  if (params.doctor_id) qs.set("doctor_id", params.doctor_id);
  if (params.registration_status)
    qs.set("registration_status", params.registration_status);
  if (params.appointment_status) qs.set("appointment_status", params.appointment_status);
  if (params.camp_a_id) qs.set("camp_a_id", params.camp_a_id);
  if (params.camp_b_id) qs.set("camp_b_id", params.camp_b_id);
  return qs.toString();
}

function basePaths(scope: "ADMIN" | "ORGANIZER") {
  return scope === "ADMIN"
    ? { analytics: "/admin/analytics", reports: "/admin/reports" }
    : { analytics: "/organizer/analytics/command", reports: "/organizer/reports" };
}

export async function fetchAnalyticsFilters(
  scope: "ADMIN" | "ORGANIZER"
): Promise<AnalyticsFilterOptions> {
  return apiRequest<AnalyticsFilterOptions>(`${basePaths(scope).analytics}/filters`, {
    cache: "no-store",
  });
}

export async function fetchAnalyticsOverview(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<CommandCenterOverview> {
  return apiRequest<CommandCenterOverview>(
    `${basePaths(scope).analytics}/overview?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function fetchCampAnalytics(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<HealthCampAnalytics> {
  return apiRequest<HealthCampAnalytics>(
    `${basePaths(scope).analytics}/camps?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function fetchPatientAnalytics(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<PatientAnalytics> {
  return apiRequest<PatientAnalytics>(
    `${basePaths(scope).analytics}/patients?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function fetchAppointmentAnalytics(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<AppointmentAnalytics> {
  return apiRequest<AppointmentAnalytics>(
    `${basePaths(scope).analytics}/appointments?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function fetchDoctorAnalytics(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<DoctorAnalytics> {
  return apiRequest<DoctorAnalytics>(
    `${basePaths(scope).analytics}/doctors?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function fetchVolunteerAnalytics(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<VolunteerAnalytics> {
  return apiRequest<VolunteerAnalytics>(
    `${basePaths(scope).analytics}/volunteers?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function fetchOrganizerSummaryAnalytics(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<OrganizerAnalyticsSummary> {
  return apiRequest<OrganizerAnalyticsSummary>(
    `${basePaths(scope).analytics}/organizers?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function fetchClinicalOpsAnalytics(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<ClinicalOpsAnalytics> {
  return apiRequest<ClinicalOpsAnalytics>(
    `${basePaths(scope).analytics}/consultations?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function fetchAttendanceAnalytics(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<AttendanceAnalytics> {
  return apiRequest<AttendanceAnalytics>(
    `${basePaths(scope).analytics}/attendance?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function fetchAnalyticsInsights(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<InsightsResponse> {
  return apiRequest<InsightsResponse>(
    `${basePaths(scope).analytics}/insights?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function fetchComparativeAnalytics(
  scope: "ADMIN" | "ORGANIZER",
  params: AnalyticsFilterParams
): Promise<ComparativeAnalytics> {
  return apiRequest<ComparativeAnalytics>(
    `${basePaths(scope).analytics}/comparisons?${buildFilterQS(params)}`,
    { cache: "no-store" }
  );
}

export async function createCustomReport(
  scope: "ADMIN" | "ORGANIZER",
  payload: {
    title: string;
    report_type: AnalyticsReportType;
    output_format: AnalyticsReportFormat;
    preset: AnalyticsDatePreset;
    date_from?: string | null;
    date_to?: string | null;
    location_id?: string | null;
    camp_id?: string | null;
    organization_id?: string | null;
    selected_metrics?: string[];
    group_by?: string;
    sort_by?: string;
    sort_dir?: string;
  }
): Promise<CustomReportItem> {
  return apiRequest<CustomReportItem>(basePaths(scope).reports, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchReportsList(
  scope: "ADMIN" | "ORGANIZER",
  page = 1,
  pageSize = 10
): Promise<PaginatedReportsResponse> {
  return apiRequest<PaginatedReportsResponse>(
    `${basePaths(scope).reports}?page=${page}&page_size=${pageSize}`,
    { cache: "no-store" }
  );
}

export async function downloadAnalyticsReport(
  scope: "ADMIN" | "ORGANIZER",
  reportId: string,
  filenameHint: string
): Promise<void> {
  const token = getAccessToken();
  const res = await fetch(
    `${APP_META.apiBaseUrl}${basePaths(scope).reports}/${reportId}/download`,
    {
      credentials: "include",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    throw new Error(`Export download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filenameHint;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function fetchScheduledReports(
  scope: "ADMIN" | "ORGANIZER"
): Promise<ScheduledReportItem[]> {
  return apiRequest<ScheduledReportItem[]>(`${basePaths(scope).reports}/schedules`, {
    cache: "no-store",
  });
}

export async function createScheduledReport(
  scope: "ADMIN" | "ORGANIZER",
  payload: {
    title: string;
    report_type: AnalyticsReportType;
    cadence: ReportScheduleCadence;
    output_format: AnalyticsReportFormat;
  }
): Promise<ScheduledReportItem> {
  return apiRequest<ScheduledReportItem>(`${basePaths(scope).reports}/schedules`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function runScheduledReportSweep(
  scope: "ADMIN" | "ORGANIZER"
): Promise<ScheduledReportSweepResponse> {
  return apiRequest<ScheduledReportSweepResponse>(
    `${basePaths(scope).reports}/schedules/run`,
    { method: "POST" }
  );
}

export async function fetchPersonalAnalytics(
  preset: AnalyticsDatePreset = "LAST_30_DAYS"
): Promise<RolePersonalAnalytics> {
  return apiRequest<RolePersonalAnalytics>(`/analytics/me?preset=${preset}`, {
    cache: "no-store",
  });
}
