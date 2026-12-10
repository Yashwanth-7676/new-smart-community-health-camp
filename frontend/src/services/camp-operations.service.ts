import { apiRequest } from "@/services/api-client";
import type { CampLifecycleState, PaginatedResponse } from "@/types/auth";
import type {
  CampAnalyticsDetailResponse,
  CampAnalyticsSummaryResponse,
  CampIssueCategory,
  CampIssuePriority,
  CampIssueResponse,
  CampIssueStatus,
  CampLocationDetailItem,
  CampOperationItem,
  CampOperationsWorkspaceResponse,
  ChecklistPhase,
  ChecklistSummaryResponse,
  StaffRosterMember,
} from "@/types/camp-operations";

export async function fetchCampOperationsList(params?: {
  search?: string;
  lifecycle_state?: CampLifecycleState | "";
  city?: string;
  category?: string;
  page?: number;
  page_size?: number;
}): Promise<PaginatedResponse<CampOperationItem>> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.lifecycle_state) qs.set("lifecycle_state", params.lifecycle_state);
  if (params?.city) qs.set("city", params.city);
  if (params?.category) qs.set("category", params.category);
  qs.set("page", String(params?.page ?? 1));
  qs.set("page_size", String(params?.page_size ?? 12));
  return apiRequest<PaginatedResponse<CampOperationItem>>(`/camps?${qs.toString()}`, {
    cache: "no-store",
  });
}

export async function fetchCampOperationsWorkspace(
  campId: string
): Promise<CampOperationsWorkspaceResponse> {
  return apiRequest<CampOperationsWorkspaceResponse>(`/camps/${campId}/operations`, {
    cache: "no-store",
  });
}

export async function fetchCampOperationLocations(): Promise<CampLocationDetailItem[]> {
  return apiRequest<CampLocationDetailItem[]>("/camps/locations", {
    cache: "no-store",
  });
}

export async function createCampOperationLocation(payload: {
  name: string;
  address_line: string;
  city: string;
  district?: string | null;
  state?: string | null;
  facilities?: string[];
  venue_capacity?: number | null;
  accessibility_info?: string | null;
  max_stations?: number;
}): Promise<CampLocationDetailItem> {
  return apiRequest<CampLocationDetailItem>("/camps/locations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCampOperationLocation(
  locationId: string,
  payload: Partial<{
    name: string;
    address_line: string;
    city: string;
    district: string | null;
    state: string | null;
    facilities: string[];
    status: "ACTIVE" | "INACTIVE" | "MAINTENANCE";
    venue_capacity: number | null;
    max_stations: number;
  }>
): Promise<CampLocationDetailItem> {
  return apiRequest<CampLocationDetailItem>(`/camps/locations/${locationId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function createCampOperation(payload: {
  title: string;
  description?: string;
  location_id: string;
  category?: string;
  specialties?: string[];
  required_facilities?: string[];
  operational_instructions?: string;
  start_datetime: string;
  end_datetime: string;
  registration_open_at?: string | null;
  registration_deadline?: string | null;
  contact_info?: string;
  max_capacity: number;
  initial_state?: CampLifecycleState;
}): Promise<CampOperationItem> {
  return apiRequest<CampOperationItem>("/camps", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCampOperation(
  campId: string,
  payload: Partial<{
    title: string;
    description: string;
    location_id: string;
    category: string;
    specialties: string[];
    required_facilities: string[];
    operational_instructions: string;
    start_datetime: string;
    end_datetime: string;
    registration_open_at: string | null;
    registration_deadline: string | null;
    contact_info: string;
    max_capacity: number;
  }>
): Promise<CampOperationItem> {
  return apiRequest<CampOperationItem>(`/camps/${campId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

const ACTION_TO_PATH: Record<string, string> = {
  submit: "submit",
  approve: "approve",
  reject: "reject",
  schedule: "schedule",
  open_registration: "open-registration",
  close_registration: "close-registration",
  start: "start",
  complete: "complete",
  cancel: "cancel",
};

export async function transitionCampLifecycle(
  campId: string,
  action: string,
  reason?: string
): Promise<CampOperationItem> {
  const slug = ACTION_TO_PATH[action] ?? action;
  return apiRequest<CampOperationItem>(`/camps/${campId}/${slug}`, {
    method: "POST",
    body: JSON.stringify({ reason: reason || null }),
  });
}

export async function addCampChecklistItem(
  campId: string,
  payload: {
    phase: ChecklistPhase;
    title: string;
    description?: string;
    responsible_user_id?: string | null;
    due_at?: string | null;
  }
): Promise<ChecklistSummaryResponse> {
  return apiRequest<ChecklistSummaryResponse>(`/camps/${campId}/checklist`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCampChecklistItem(
  campId: string,
  itemId: string,
  payload: {
    is_completed?: boolean;
    notes?: string;
    title?: string;
    phase?: ChecklistPhase;
  }
): Promise<ChecklistSummaryResponse> {
  return apiRequest<ChecklistSummaryResponse>(`/camps/${campId}/checklist/${itemId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteCampChecklistItem(
  campId: string,
  itemId: string
): Promise<ChecklistSummaryResponse> {
  return apiRequest<ChecklistSummaryResponse>(`/camps/${campId}/checklist/${itemId}`, {
    method: "DELETE",
  });
}

export async function reportCampOperationalIssue(
  campId: string,
  payload: {
    category: CampIssueCategory;
    title: string;
    description: string;
    priority: CampIssuePriority;
  }
): Promise<CampIssueResponse> {
  return apiRequest<CampIssueResponse>(`/camps/${campId}/issues`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCampOperationalIssue(
  campId: string,
  issueId: string,
  payload: {
    status?: CampIssueStatus;
    priority?: CampIssuePriority;
    assigned_to_user_id?: string | null;
    resolution_notes?: string;
  }
): Promise<CampIssueResponse> {
  return apiRequest<CampIssueResponse>(`/camps/${campId}/issues/${issueId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function assignCampDoctorOp(
  campId: string,
  payload: { user_id: string; station_label: string }
): Promise<StaffRosterMember[]> {
  return apiRequest<StaffRosterMember[]>(`/camps/${campId}/doctors`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function removeCampDoctorOp(
  campId: string,
  doctorUserId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/camps/${campId}/doctors/${doctorUserId}`, {
    method: "DELETE",
  });
}

export async function assignCampVolunteerOp(
  campId: string,
  payload: {
    user_id: string;
    station_label: string;
    reporting_instructions?: string;
  }
): Promise<StaffRosterMember[]> {
  return apiRequest<StaffRosterMember[]>(`/camps/${campId}/volunteers`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function removeCampVolunteerOp(
  campId: string,
  volunteerUserId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(
    `/camps/${campId}/volunteers/${volunteerUserId}`,
    { method: "DELETE" }
  );
}

export async function sendCampOperationalAnnouncement(
  campId: string,
  payload: {
    audience: "ALL" | "PATIENTS" | "DOCTORS" | "VOLUNTEERS";
    title: string;
    message: string;
  }
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/camps/${campId}/announcements`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchCampAnalyticsSummary(): Promise<CampAnalyticsSummaryResponse> {
  return apiRequest<CampAnalyticsSummaryResponse>("/camps/analytics/summary", {
    cache: "no-store",
  });
}

export async function fetchSingleCampAnalytics(
  campId: string
): Promise<CampAnalyticsDetailResponse> {
  return apiRequest<CampAnalyticsDetailResponse>(`/camps/${campId}/analytics`, {
    cache: "no-store",
  });
}
