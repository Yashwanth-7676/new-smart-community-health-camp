import { APP_META } from "@/constants/theme";
import { apiRequest, getAccessToken } from "@/services/api-client";
import type { NotificationCategory } from "@/types/auth";
import type {
  CampAnnouncementCreateInput,
  CampAnnouncementItem,
  CentralNotificationItem,
  NotificationDeliveryItem,
  NotificationPreference,
  NotificationPreferenceUpdate,
  NotificationPriority,
  PaginatedNotificationInboxResponse,
  RealtimeNotificationEvent,
  ReminderRunResponse,
} from "@/types/communication";

export async function fetchCentralNotifications(params: {
  category?: NotificationCategory | "";
  priority?: NotificationPriority | "";
  is_read?: boolean | "";
  search?: string;
  date_from?: string;
  date_to?: string;
  sort?: "newest" | "oldest";
  include_archived?: boolean;
  page?: number;
  page_size?: number;
}): Promise<PaginatedNotificationInboxResponse> {
  const qs = new URLSearchParams();
  if (params.category) qs.set("category", params.category);
  if (params.priority) qs.set("priority", params.priority);
  if (params.is_read !== "" && params.is_read !== undefined) {
    qs.set("is_read", String(params.is_read));
  }
  if (params.search) qs.set("search", params.search);
  if (params.date_from) qs.set("date_from", params.date_from);
  if (params.date_to) qs.set("date_to", params.date_to);
  if (params.sort) qs.set("sort", params.sort);
  if (params.include_archived) qs.set("include_archived", "true");
  qs.set("page", String(params.page ?? 1));
  qs.set("page_size", String(params.page_size ?? 15));
  return apiRequest<PaginatedNotificationInboxResponse>(
    `/notifications?${qs.toString()}`,
    { cache: "no-store" }
  );
}

export async function fetchUnreadNotificationCount(): Promise<{ unread_count: number }> {
  return apiRequest<{ unread_count: number }>("/notifications/unread-count", {
    cache: "no-store",
  });
}

export async function markCentralNotificationRead(
  notificationId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/notifications/${notificationId}/read`, {
    method: "PATCH",
  });
}

export async function markAllCentralNotificationsRead(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/notifications/read-all", {
    method: "PATCH",
  });
}

export async function archiveCentralNotification(
  notificationId: string
): Promise<CentralNotificationItem> {
  return apiRequest<CentralNotificationItem>(`/notifications/${notificationId}/archive`, {
    method: "PATCH",
  });
}

export async function deleteCentralNotification(
  notificationId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/notifications/${notificationId}`, {
    method: "DELETE",
  });
}

export async function fetchNotificationPreferences(): Promise<NotificationPreference> {
  return apiRequest<NotificationPreference>("/notifications/preferences", {
    cache: "no-store",
  });
}

export async function updateNotificationPreferences(
  payload: NotificationPreferenceUpdate
): Promise<NotificationPreference> {
  return apiRequest<NotificationPreference>("/notifications/preferences", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function fetchAnnouncements(): Promise<CampAnnouncementItem[]> {
  return apiRequest<CampAnnouncementItem[]>("/announcements", { cache: "no-store" });
}

export async function createCampAnnouncement(
  payload: CampAnnouncementCreateInput
): Promise<CampAnnouncementItem> {
  return apiRequest<CampAnnouncementItem>("/announcements", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function publishCampAnnouncement(
  announcementId: string
): Promise<CampAnnouncementItem> {
  return apiRequest<CampAnnouncementItem>(`/announcements/${announcementId}/publish`, {
    method: "POST",
  });
}

export async function fetchNotificationDeliveries(
  params: {
    status?: string;
    template_key?: string;
    date_from?: string;
    date_to?: string;
  } = {}
): Promise<NotificationDeliveryItem[]> {
  const qs = new URLSearchParams();
  if (params.status) qs.set("status", params.status);
  if (params.template_key) qs.set("template_key", params.template_key);
  if (params.date_from) qs.set("date_from", params.date_from);
  if (params.date_to) qs.set("date_to", params.date_to);
  const suffix = qs.size > 0 ? `?${qs.toString()}` : "";
  return apiRequest<NotificationDeliveryItem[]>(`/notifications/deliveries${suffix}`, {
    cache: "no-store",
  });
}

export async function requestSmsPhoneVerification(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/notifications/sms/phone-verification", {
    method: "POST",
  });
}

export async function confirmSmsPhoneVerification(
  code: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(
    "/notifications/sms/phone-verification/confirm",
    {
      method: "POST",
      body: JSON.stringify({ code }),
    }
  );
}

export async function retryNotificationDelivery(
  deliveryId: string
): Promise<NotificationDeliveryItem> {
  return apiRequest<NotificationDeliveryItem>(
    `/notifications/deliveries/${deliveryId}/retry`,
    { method: "POST" }
  );
}

export async function runReminderSweep(payload?: {
  custom_hours_ahead?: number | null;
  include_camp_and_task_reminders?: boolean;
}): Promise<ReminderRunResponse> {
  return apiRequest<ReminderRunResponse>("/notifications/reminders/run", {
    method: "POST",
    body: JSON.stringify(payload ?? { include_camp_and_task_reminders: true }),
  });
}

export function subscribeNotificationStream(
  onEvent: (event: RealtimeNotificationEvent) => void,
  onStatusChange: (status: "connected" | "reconnecting" | "offline") => void
): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retryDelayMs = 2000;

  const connect = async () => {
    if (stopped) return;
    const token = getAccessToken();
    if (!token) {
      onStatusChange("offline");
      return;
    }

    controller = new AbortController();
    try {
      const res = await fetch(`${APP_META.apiBaseUrl}/notifications/stream`, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        credentials: "include",
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`SSE error (${res.status})`);
      }

      onStatusChange("connected");
      retryDelayMs = 2000;

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const rawLine of lines) {
          const trimmed = rawLine.trim();
          if (trimmed.startsWith("data: ")) {
            try {
              const payload = JSON.parse(trimmed.slice(6)) as RealtimeNotificationEvent;
              onEvent(payload);
            } catch {
              // ignore malformed chunk
            }
          }
        }
      }
    } catch {
      if (stopped) return;
    }

    if (!stopped) {
      onStatusChange("reconnecting");
      timer = setTimeout(() => {
        retryDelayMs = Math.min(15000, retryDelayMs * 2);
        void connect();
      }, retryDelayMs);
    }
  };

  void connect();

  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    if (controller) controller.abort();
  };
}
