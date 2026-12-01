import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminNotificationsPage from "@/app/dashboard/admin/notifications/page";
import PatientNotificationsPage from "@/app/dashboard/patient/notifications/page";
import { ToastProvider } from "@/components/feedback/Toast";
import * as adminService from "@/services/admin.service";
import * as commService from "@/services/communication.service";
import type {
  CampAnnouncementItem,
  CentralNotificationItem,
  NotificationDeliveryItem,
  NotificationPreference,
  RealtimeNotificationEvent,
} from "@/types/communication";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/services/admin.service", () => ({
  fetchAdminCamps: vi.fn(),
}));

vi.mock("@/services/communication.service", () => ({
  fetchCentralNotifications: vi.fn(),
  markCentralNotificationRead: vi.fn(),
  markAllCentralNotificationsRead: vi.fn(),
  archiveCentralNotification: vi.fn(),
  deleteCentralNotification: vi.fn(),
  fetchNotificationPreferences: vi.fn(),
  updateNotificationPreferences: vi.fn(),
  fetchAnnouncements: vi.fn(),
  createCampAnnouncement: vi.fn(),
  publishCampAnnouncement: vi.fn(),
  fetchNotificationDeliveries: vi.fn(),
  retryNotificationDelivery: vi.fn(),
  runReminderSweep: vi.fn(),
  subscribeNotificationStream: vi.fn(),
}));

const mockedComm = vi.mocked(commService);
const mockedAdmin = vi.mocked(adminService);

const NOTIF_APPT: CentralNotificationItem = {
  id: "notif-1",
  category: "APPOINTMENT",
  priority: "HIGH",
  title: "Appointment Reminder (24h)",
  body: "Visit Dr. Alpha at Metro Camp tomorrow.",
  action_url: "/dashboard/patient/appointments",
  is_read: false,
  created_at: "2026-12-01T09:00:00Z",
  expires_at: null,
  archived_at: null,
};

const NOTIF_SEC: CentralNotificationItem = {
  id: "notif-2",
  category: "SECURITY",
  priority: "CRITICAL",
  title: "New Sign-In Detected",
  body: "Mandatory security alert recorded.",
  action_url: null,
  is_read: true,
  created_at: "2026-12-01T08:00:00Z",
  expires_at: null,
  archived_at: null,
};

const DEFAULT_PREFS: NotificationPreference = {
  appointment_reminders: true,
  camp_announcements: true,
  assignment_notifications: true,
  system_notifications: true,
  email_enabled: true,
  push_enabled: false,
  sms_enabled: false,
  sms_reminders_enabled: false,
  phone_verified: false,
  quiet_hours_start: null,
  quiet_hours_end: null,
  security_alerts_mandatory: true,
  email_configured: false,
  sms_configured: false,
  push_configured: false,
};

const DRAFT_ANNOUNCEMENT: CampAnnouncementItem = {
  id: "ann-1",
  announcement_reference: "ANN-1001",
  camp_id: "camp-1",
  camp_title: "Metro Community Camp",
  author_user_id: "admin-1",
  author_name: "System Admin",
  title: "Gate A Entry Protocol",
  message: "Arrive 15 minutes before slot.",
  audience: "ALL_CAMP_PARTICIPANTS",
  priority: "HIGH",
  status: "DRAFT",
  publish_at: null,
  published_at: null,
  expires_at: null,
  recipient_count: 0,
  created_at: "2026-12-01T07:00:00Z",
};

const FAILED_DELIVERY: NotificationDeliveryItem = {
  id: "del-1",
  notification_id: "notif-2",
  user_id: "user-1",
  camp_id: null,
  channel: "EMAIL",
  event_type: "SECURITY",
  template_key: null,
  status: "FAILED",
  attempt_count: 1,
  last_attempt_at: "2026-12-01T08:00:00Z",
  next_attempt_at: null,
  delivered_at: null,
  provider_name: null,
  provider_response_code: null,
  masked_recipient: null,
  failure_category: "SMTP_CONNECTION_ERROR",
  failure_detail: "Transient timeout",
  dead_lettered_at: null,
  created_at: "2026-12-01T08:00:00Z",
};

describe("Step 17 Communication Center", () => {
  let streamCallback: ((ev: RealtimeNotificationEvent) => void) | null = null;
  let statusCallback: ((s: "connected" | "reconnecting" | "offline") => void) | null =
    null;

  beforeEach(() => {
    vi.clearAllMocks();
    streamCallback = null;
    statusCallback = null;

    mockedAdmin.fetchAdminCamps.mockResolvedValue({
      items: [
        {
          id: "camp-1",
          title: "Metro Community Camp",
          description: "General camp",
          organizer_name: "Org",
          location_id: "loc-1",
          location_name: "Metro Hall",
          city: "Austin",
          specialties: ["General Medicine"],
          start_datetime: "2026-12-05T09:00:00Z",
          end_datetime: "2026-12-05T17:00:00Z",
          max_capacity: 50,
          assigned_doctors_count: 2,
          assigned_volunteers_count: 3,
          registrations_count: 10,
          status: "UPCOMING",
          created_at: "2026-12-01T00:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 100,
      total_pages: 1,
    });

    mockedComm.fetchCentralNotifications.mockResolvedValue({
      items: [NOTIF_APPT, NOTIF_SEC],
      unread_count: 1,
      total: 2,
      page: 1,
      page_size: 12,
      total_pages: 1,
    });
    mockedComm.fetchNotificationPreferences.mockResolvedValue(DEFAULT_PREFS);
    mockedComm.fetchAnnouncements.mockResolvedValue([DRAFT_ANNOUNCEMENT]);
    mockedComm.fetchNotificationDeliveries.mockResolvedValue([FAILED_DELIVERY]);
    mockedComm.markCentralNotificationRead.mockResolvedValue({ message: "ok" });
    mockedComm.markAllCentralNotificationsRead.mockResolvedValue({ message: "ok" });
    mockedComm.archiveCentralNotification.mockResolvedValue(NOTIF_APPT);
    mockedComm.deleteCentralNotification.mockResolvedValue({ message: "ok" });
    mockedComm.updateNotificationPreferences.mockImplementation(async (patch) => ({
      ...DEFAULT_PREFS,
      ...patch,
    }));
    mockedComm.createCampAnnouncement.mockResolvedValue({
      ...DRAFT_ANNOUNCEMENT,
      id: "ann-2",
      announcement_reference: "ANN-1002",
      title: "Pharmacy Queue Update",
      status: "PUBLISHED",
      recipient_count: 14,
    });
    mockedComm.publishCampAnnouncement.mockResolvedValue({
      ...DRAFT_ANNOUNCEMENT,
      status: "PUBLISHED",
      recipient_count: 12,
    });
    mockedComm.retryNotificationDelivery.mockResolvedValue({
      ...FAILED_DELIVERY,
      status: "SENT",
      attempt_count: 2,
      failure_category: null,
    });
    mockedComm.runReminderSweep.mockResolvedValue({
      scheduled_jobs_created: 3,
      sent_count: 2,
      suppressed_cancelled_count: 1,
      skipped_preference_count: 0,
      failed_count: 0,
      retried_count: 0,
    });

    mockedComm.subscribeNotificationStream.mockImplementation((onEvent, onStatus) => {
      streamCallback = onEvent;
      statusCallback = onStatus ?? null;
      return vi.fn();
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders patient inbox, handles SSE live updates, filters, and prevents announcement authoring", async () => {
    render(
      <ToastProvider>
        <PatientNotificationsPage />
      </ToastProvider>
    );

    await waitFor(() =>
      expect(screen.getByText("Appointment Reminder (24h)")).toBeInTheDocument()
    );
    expect(screen.getByText("New Sign-In Detected")).toBeInTheDocument();
    expect(screen.getByText("1 Unread")).toBeInTheDocument();
    expect(screen.getByText("Reconnecting Stream")).toBeInTheDocument();

    // SSE connect + live incoming notification
    statusCallback?.("connected");
    streamCallback?.({ type: "connected", unread_count: 2 });
    await waitFor(() =>
      expect(screen.getByText("Live Stream Active")).toBeInTheDocument()
    );
    expect(screen.getByText("2 Unread")).toBeInTheDocument();

    streamCallback?.({
      type: "notification",
      id: "notif-3",
      category: "PRESCRIPTION",
      priority: "NORMAL",
      title: "New Prescription Issued",
      body: "Prescription ready for review.",
    });
    await waitFor(() =>
      expect(screen.getByText("New Prescription Issued")).toBeInTheDocument()
    );

    // Search filter passes query param cleanly
    fireEvent.change(screen.getByPlaceholderText("Title or body text..."), {
      target: { value: "Reminder" },
    });
    await waitFor(() =>
      expect(mockedComm.fetchCentralNotifications).toHaveBeenCalledWith(
        expect.objectContaining({ search: "Reminder" })
      )
    );

    // Patient cannot compose announcements
    fireEvent.click(screen.getByRole("tab", { name: /Announcements/i }));
    await waitFor(() =>
      expect(screen.getByText("Gate A Entry Protocol")).toBeInTheDocument()
    );
    expect(
      screen.queryByText("Publish Authorized Camp Announcement")
    ).not.toBeInTheDocument();

    // Toggle preferences & keep security alert notice visible
    fireEvent.click(screen.getByRole("tab", { name: /Preferences/i }));
    await waitFor(() =>
      expect(screen.getByText("Mandatory Security & Critical Alerts")).toBeInTheDocument()
    );
    const apptToggle = screen.getByLabelText(/Appointment Reminders/i);
    fireEvent.click(apptToggle);
    await waitFor(() =>
      expect(mockedComm.updateNotificationPreferences).toHaveBeenCalledWith({
        appointment_reminders: false,
      })
    );
  });

  it("supports admin announcements, a read-only delivery log, and reminder sweep", async () => {
    render(
      <ToastProvider>
        <AdminNotificationsPage />
      </ToastProvider>
    );

    await waitFor(() =>
      expect(screen.getByText("Appointment Reminder (24h)")).toBeInTheDocument()
    );

    fireEvent.click(screen.getAllByRole("button", { name: /Mark Read/i })[0]);
    await waitFor(() =>
      expect(mockedComm.markCentralNotificationRead).toHaveBeenCalledWith("notif-1")
    );

    fireEvent.click(screen.getAllByRole("button", { name: /Archive/i })[0]);
    await waitFor(() =>
      expect(mockedComm.archiveCentralNotification).toHaveBeenCalledWith("notif-1")
    );

    fireEvent.click(screen.getAllByRole("button", { name: /Delete/i })[0]);
    await waitFor(() =>
      expect(mockedComm.deleteCentralNotification).toHaveBeenCalledWith("notif-1")
    );

    // Admin announcement authoring + publish draft
    fireEvent.click(screen.getByRole("tab", { name: /Announcements/i }));
    await waitFor(() =>
      expect(screen.getByText("Publish Authorized Camp Announcement")).toBeInTheDocument()
    );

    fireEvent.change(screen.getByPlaceholderText("e.g. Gate A Reporting Instructions"), {
      target: { value: "Pharmacy Queue Update" },
    });
    fireEvent.change(screen.getByLabelText(/Announcement Message/i), {
      target: { value: "Counter B is now open for pickup." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Publish Announcement/i }));
    await waitFor(() =>
      expect(mockedComm.createCampAnnouncement).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Pharmacy Queue Update",
          publish_now: true,
        })
      )
    );

    fireEvent.click(screen.getByRole("button", { name: /Publish Now/i }));
    await waitFor(() =>
      expect(mockedComm.publishCampAnnouncement).toHaveBeenCalledWith("ann-1")
    );

    // Delivery log is read-only for staff and can be filtered.
    fireEvent.click(screen.getByRole("tab", { name: /Delivery Log/i }));
    await waitFor(() =>
      expect(screen.getByText(/SMTP_CONNECTION_ERROR/)).toBeInTheDocument()
    );
    expect(screen.getByLabelText("Status")).toBeInTheDocument();
    expect(screen.getByLabelText("Template")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Retry/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Run Reminder Sweep/i }));
    await waitFor(() =>
      expect(mockedComm.runReminderSweep).toHaveBeenCalledWith({
        include_camp_and_task_reminders: true,
      })
    );
  });
});
