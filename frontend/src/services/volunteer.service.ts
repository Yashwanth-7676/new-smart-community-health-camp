import { apiRequest } from "@/services/api-client";
import type { NotificationCategory, NotificationListResponse } from "@/types/auth";
import type {
  VolunteerAssignmentItem,
  VolunteerAssignmentStatus,
  VolunteerAssistedRegistrationItem,
  VolunteerOverview,
  VolunteerProfile,
  VolunteerTaskItem,
  VolunteerTaskStatus,
} from "@/types/volunteer";

export async function fetchVolunteerOverview(): Promise<VolunteerOverview> {
  return apiRequest<VolunteerOverview>("/volunteer/overview", { cache: "no-store" });
}

export async function fetchVolunteerAssignments(params?: {
  search?: string;
  status_filter?: VolunteerAssignmentStatus | "";
  date_from?: string;
}): Promise<VolunteerAssignmentItem[]> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.status_filter) qs.set("status_filter", params.status_filter);
  if (params?.date_from) qs.set("date_from", params.date_from);
  const query = qs.toString();
  return apiRequest<VolunteerAssignmentItem[]>(
    `/volunteer/assignments${query ? `?${query}` : ""}`,
    { cache: "no-store" }
  );
}

export async function fetchVolunteerSchedule(
  dateFrom?: string
): Promise<VolunteerAssignmentItem[]> {
  const qs = dateFrom ? `?date_from=${encodeURIComponent(dateFrom)}` : "";
  return apiRequest<VolunteerAssignmentItem[]>(`/volunteer/schedule${qs}`, {
    cache: "no-store",
  });
}

export async function fetchVolunteerTasks(params?: {
  status_filter?: VolunteerTaskStatus | "";
  camp_id?: string;
}): Promise<VolunteerTaskItem[]> {
  const qs = new URLSearchParams();
  if (params?.status_filter) qs.set("status_filter", params.status_filter);
  if (params?.camp_id) qs.set("camp_id", params.camp_id);
  const query = qs.toString();
  return apiRequest<VolunteerTaskItem[]>(`/volunteer/tasks${query ? `?${query}` : ""}`, {
    cache: "no-store",
  });
}

export async function updateVolunteerTask(
  taskId: string,
  payload: { status: "IN_PROGRESS" | "COMPLETED" | "BLOCKED"; issue_note?: string }
): Promise<VolunteerTaskItem> {
  return apiRequest<VolunteerTaskItem>(`/volunteer/tasks/${taskId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchVolunteerAttendance(): Promise<VolunteerAssignmentItem[]> {
  return apiRequest<VolunteerAssignmentItem[]>("/volunteer/attendance", {
    cache: "no-store",
  });
}

export async function checkInVolunteerAssignment(
  assignmentId: string
): Promise<VolunteerAssignmentItem> {
  return apiRequest<VolunteerAssignmentItem>("/volunteer/attendance/check-in", {
    method: "POST",
    body: JSON.stringify({ assignment_id: assignmentId }),
  });
}

export async function checkOutVolunteerAssignment(
  assignmentId: string
): Promise<VolunteerAssignmentItem> {
  return apiRequest<VolunteerAssignmentItem>("/volunteer/attendance/check-out", {
    method: "POST",
    body: JSON.stringify({ assignment_id: assignmentId }),
  });
}

export async function fetchVolunteerAssistedRegistrations(): Promise<
  VolunteerAssistedRegistrationItem[]
> {
  return apiRequest<VolunteerAssistedRegistrationItem[]>(
    "/volunteer/registration-assistance",
    { cache: "no-store" }
  );
}

export async function submitVolunteerRegistrationAssistance(payload: {
  camp_id: string;
  patient_identifier: string;
  notes?: string;
}): Promise<VolunteerAssistedRegistrationItem> {
  return apiRequest<VolunteerAssistedRegistrationItem>(
    "/volunteer/registration-assistance",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function fetchVolunteerNotifications(
  category?: NotificationCategory | ""
): Promise<NotificationListResponse> {
  const qs = category ? `?category=${category}` : "";
  return apiRequest<NotificationListResponse>(`/volunteer/notifications${qs}`, {
    cache: "no-store",
  });
}

export async function markVolunteerNotificationRead(
  notificationId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(
    `/volunteer/notifications/${notificationId}/read`,
    { method: "PATCH" }
  );
}

export async function markAllVolunteerNotificationsRead(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/volunteer/notifications/read-all", {
    method: "POST",
  });
}

export async function fetchVolunteerProfile(): Promise<VolunteerProfile> {
  return apiRequest<VolunteerProfile>("/volunteer/profile", { cache: "no-store" });
}

export async function updateVolunteerProfile(payload: {
  full_name: string;
  phone?: string;
  emergency_contact?: string;
  experience_summary: string;
  availability: string;
  skills: string[];
  languages_spoken: string[];
  interests: string[];
}): Promise<VolunteerProfile> {
  return apiRequest<VolunteerProfile>("/volunteer/profile", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
