import type { NotificationCategory } from "@/types/auth";

export type NotificationPriority = "LOW" | "NORMAL" | "HIGH" | "CRITICAL";

export type AnnouncementAudience =
  | "ALL_ASSIGNED_DOCTORS"
  | "ALL_ASSIGNED_VOLUNTEERS"
  | "REGISTERED_PATIENTS"
  | "AUTHORIZED_ORGANIZERS"
  | "ALL_CAMP_PARTICIPANTS"
  | "PLATFORM_ALL";

export type AnnouncementStatus =
  "DRAFT" | "SCHEDULED" | "PUBLISHED" | "EXPIRED" | "CANCELLED";

export type DeliveryChannel = "IN_APP" | "EMAIL" | "SMS" | "PUSH";
export type DeliveryStatus =
  "PENDING" | "PROCESSING" | "SENT" | "DELIVERED" | "FAILED" | "CANCELLED";

export interface CentralNotificationItem {
  id: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  body: string;
  action_url: string | null;
  is_read: boolean;
  expires_at: string | null;
  archived_at: string | null;
  created_at: string;
}

export interface PaginatedNotificationInboxResponse {
  unread_count: number;
  items: CentralNotificationItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface NotificationPreference {
  appointment_reminders: boolean;
  camp_announcements: boolean;
  assignment_notifications: boolean;
  system_notifications: boolean;
  email_enabled: boolean;
  push_enabled: boolean;
  sms_enabled: boolean;
  sms_reminders_enabled: boolean;
  phone_verified: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  security_alerts_mandatory: boolean;
  email_configured: boolean;
  sms_configured: boolean;
  push_configured: boolean;
}

export interface NotificationPreferenceUpdate {
  appointment_reminders?: boolean;
  camp_announcements?: boolean;
  assignment_notifications?: boolean;
  system_notifications?: boolean;
  email_enabled?: boolean;
  push_enabled?: boolean;
  sms_enabled?: boolean;
  sms_reminders_enabled?: boolean;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
}

export interface CampAnnouncementCreateInput {
  camp_id?: string | null;
  title: string;
  message: string;
  audience: AnnouncementAudience;
  priority: NotificationPriority;
  publish_now: boolean;
  publish_at?: string | null;
  expires_at?: string | null;
}

export interface CampAnnouncementItem {
  id: string;
  announcement_reference: string;
  camp_id: string | null;
  camp_title: string | null;
  author_user_id: string | null;
  author_name: string | null;
  title: string;
  message: string;
  audience: AnnouncementAudience;
  priority: NotificationPriority;
  status: AnnouncementStatus;
  publish_at: string | null;
  expires_at: string | null;
  published_at: string | null;
  recipient_count: number;
  created_at: string;
}

export interface NotificationDeliveryItem {
  id: string;
  notification_id: string | null;
  user_id: string;
  camp_id: string | null;
  channel: DeliveryChannel;
  event_type: string;
  template_key: string | null;
  status: DeliveryStatus;
  attempt_count: number;
  last_attempt_at: string | null;
  next_attempt_at: string | null;
  delivered_at: string | null;
  provider_name: string | null;
  provider_response_code: string | null;
  masked_recipient: string | null;
  failure_category: string | null;
  failure_detail: string | null;
  dead_lettered_at: string | null;
  created_at: string;
}

export interface ReminderRunResponse {
  scheduled_jobs_created: number;
  sent_count: number;
  suppressed_cancelled_count: number;
  skipped_preference_count: number;
  failed_count: number;
  retried_count: number;
}

export interface RealtimeNotificationEvent {
  type: "connected" | "notification" | "read_sync" | "read_all_sync";
  unread_count?: number;
  id?: string;
  category?: string;
  priority?: string;
  title?: string;
  body?: string;
}
