"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Archive,
  Bell,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Megaphone,
  Radio,
  RefreshCw,
  RotateCw,
  Send,
  Settings2,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  archiveCentralNotification,
  createCampAnnouncement,
  deleteCentralNotification,
  fetchAnnouncements,
  fetchCentralNotifications,
  fetchNotificationDeliveries,
  fetchNotificationPreferences,
  markAllCentralNotificationsRead,
  markCentralNotificationRead,
  publishCampAnnouncement,
  retryNotificationDelivery,
  runReminderSweep,
  requestSmsPhoneVerification,
  confirmSmsPhoneVerification,
  subscribeNotificationStream,
  updateNotificationPreferences,
} from "@/services/communication.service";
import type { NotificationCategory } from "@/types/auth";
import type {
  AnnouncementAudience,
  CampAnnouncementItem,
  CentralNotificationItem,
  NotificationDeliveryItem,
  NotificationPreference,
  NotificationPriority,
} from "@/types/communication";

export interface NotificationCampOption {
  id: string;
  title: string;
}

interface NotificationCenterWorkspaceProps {
  roleMode: "ADMIN" | "DOCTOR" | "PATIENT" | "ORGANIZER" | "VOLUNTEER";
  availableCamps?: NotificationCampOption[];
}

type CenterTab = "INBOX" | "ANNOUNCEMENTS" | "PREFERENCES" | "DELIVERIES";

const CATEGORY_OPTIONS: { value: NotificationCategory | ""; label: string }[] = [
  { value: "", label: "All Categories" },
  { value: "APPOINTMENT", label: "Appointments" },
  { value: "CAMP", label: "Health Camps" },
  { value: "REGISTRATION", label: "Registrations" },
  { value: "PRESCRIPTION", label: "Prescriptions" },
  { value: "CONSULTATION", label: "Consultations" },
  { value: "ASSIGNMENT", label: "Assignments & Tasks" },
  { value: "ATTENDANCE", label: "Attendance" },
  { value: "ANNOUNCEMENT", label: "Announcements" },
  { value: "APPROVAL", label: "Approvals" },
  { value: "SYSTEM", label: "System" },
  { value: "SECURITY", label: "Security (Mandatory)" },
];

const PRIORITY_OPTIONS: { value: NotificationPriority | ""; label: string }[] = [
  { value: "", label: "All Priorities" },
  { value: "CRITICAL", label: "Critical" },
  { value: "HIGH", label: "High" },
  { value: "NORMAL", label: "Normal" },
  { value: "LOW", label: "Low" },
];

const PRIORITY_TONE: Record<
  NotificationPriority,
  "crimson" | "amber" | "cyan" | "neutral"
> = {
  CRITICAL: "crimson",
  HIGH: "amber",
  NORMAL: "cyan",
  LOW: "neutral",
};

const AUDIENCE_OPTIONS: { value: AnnouncementAudience; label: string }[] = [
  { value: "ALL_CAMP_PARTICIPANTS", label: "All Camp Participants" },
  { value: "ALL_ASSIGNED_DOCTORS", label: "All Assigned Doctors" },
  { value: "ALL_ASSIGNED_VOLUNTEERS", label: "All Assigned Volunteers" },
  { value: "REGISTERED_PATIENTS", label: "Registered Patients" },
  { value: "AUTHORIZED_ORGANIZERS", label: "Authorized Organizers" },
  { value: "PLATFORM_ALL", label: "Platform-Wide Broadcast (Admin Only)" },
];

export function NotificationCenterWorkspace({
  roleMode,
  availableCamps = [],
}: NotificationCenterWorkspaceProps) {
  const { pushToast } = useToast();
  const canAuthorAnnouncements = roleMode === "ADMIN" || roleMode === "ORGANIZER";

  const [tab, setTab] = useState<CenterTab>("INBOX");
  const [streamStatus, setStreamStatus] = useState<
    "connected" | "reconnecting" | "offline"
  >("reconnecting");

  // Inbox state
  const [items, setItems] = useState<CentralNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [category, setCategory] = useState<NotificationCategory | "">("");
  const [priority, setPriority] = useState<NotificationPriority | "">("");
  const [readFilter, setReadFilter] = useState<"" | "unread" | "read">("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loadingInbox, setLoadingInbox] = useState(true);
  const [busyAction, setBusyAction] = useState(false);

  // Announcements state
  const [announcements, setAnnouncements] = useState<CampAnnouncementItem[]>([]);
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annCampId, setAnnCampId] = useState(availableCamps[0]?.id ?? "");
  const [annAudience, setAnnAudience] = useState<AnnouncementAudience>(
    availableCamps.length > 0 ? "ALL_CAMP_PARTICIPANTS" : "PLATFORM_ALL"
  );
  const [annPriority, setAnnPriority] = useState<NotificationPriority>("NORMAL");
  const [annPublishNow, setAnnPublishNow] = useState(true);

  // Preferences state
  const [prefs, setPrefs] = useState<NotificationPreference | null>(null);
  const [phoneCode, setPhoneCode] = useState("");
  const [deliveryStatus, setDeliveryStatus] = useState("");
  const [deliveryTemplate, setDeliveryTemplate] = useState("");
  const [deliveryDateFrom, setDeliveryDateFrom] = useState("");
  const [deliveryDateTo, setDeliveryDateTo] = useState("");

  // Deliveries state
  const [deliveries, setDeliveries] = useState<NotificationDeliveryItem[]>([]);

  const loadInbox = useCallback(async () => {
    setLoadingInbox(true);
    try {
      const res = await fetchCentralNotifications({
        category,
        priority,
        is_read: readFilter === "" ? "" : readFilter === "read",
        search,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        sort: sortOrder,
        include_archived: includeArchived,
        page,
        page_size: 15,
      });
      setItems(res.items);
      setUnreadCount(res.unread_count);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch (err) {
      pushToast({
        title: "Failed to load notifications",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoadingInbox(false);
    }
  }, [
    category,
    priority,
    readFilter,
    search,
    dateFrom,
    dateTo,
    sortOrder,
    includeArchived,
    page,
    pushToast,
  ]);

  const loadSecondary = useCallback(async () => {
    try {
      const [annList, prefData, delList] = await Promise.all([
        fetchAnnouncements(),
        fetchNotificationPreferences(),
        fetchNotificationDeliveries({
          status: deliveryStatus || undefined,
          template_key: deliveryTemplate || undefined,
          date_from: deliveryDateFrom || undefined,
          date_to: deliveryDateTo || undefined,
        }),
      ]);
      setAnnouncements(annList);
      setPrefs(prefData);
      setDeliveries(delList);
    } catch {
      // ignore initial secondary errors quietly
    }
  }, [deliveryStatus, deliveryTemplate, deliveryDateFrom, deliveryDateTo]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    void loadSecondary();
  }, [loadSecondary]);

  useEffect(() => {
    if (!annCampId && availableCamps.length > 0) {
      setAnnCampId(availableCamps[0].id);
      if (annAudience === "PLATFORM_ALL" && roleMode === "ORGANIZER") {
        setAnnAudience("ALL_CAMP_PARTICIPANTS");
      }
    }
  }, [availableCamps, annCampId, annAudience, roleMode]);

  // Authenticated SSE real-time subscription + fallback refresh
  useEffect(() => {
    const unsubscribe = subscribeNotificationStream(
      (event) => {
        if (event.type === "connected" && typeof event.unread_count === "number") {
          setUnreadCount(event.unread_count);
        } else if (event.type === "notification") {
          void loadInbox();
          pushToast({
            title: event.title || "New notification",
            description: event.body,
            tone: event.priority === "CRITICAL" ? "warning" : "info",
          });
        } else if (event.type === "read_sync" || event.type === "read_all_sync") {
          void loadInbox();
        }
      },
      (status) => setStreamStatus(status)
    );
    return unsubscribe;
  }, [loadInbox, pushToast]);

  const handleMarkRead = async (id: string) => {
    try {
      await markCentralNotificationRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnreadCount((u) => Math.max(0, u - 1));
    } catch (err) {
      pushToast({
        title: "Cannot mark notification read",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleMarkAllRead = async () => {
    setBusyAction(true);
    try {
      await markAllCentralNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      pushToast({ title: "All unread notifications marked read", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Action failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleArchive = async (id: string) => {
    try {
      await archiveCentralNotification(id);
      await loadInbox();
      pushToast({ title: "Notification archived", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Archive failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteCentralNotification(id);
      await loadInbox();
      pushToast({ title: "Notification deleted", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Delete failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handlePublishAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (annTitle.trim().length < 3 || annMessage.trim().length < 5) {
      pushToast({
        title: "Incomplete announcement",
        description: "Title and message are required.",
        tone: "warning",
      });
      return;
    }
    setBusyAction(true);
    try {
      const created = await createCampAnnouncement({
        camp_id: annAudience === "PLATFORM_ALL" ? null : annCampId || null,
        title: annTitle.trim(),
        message: annMessage.trim(),
        audience: annAudience,
        priority: annPriority,
        publish_now: annPublishNow,
      });
      setAnnouncements((prev) => [created, ...prev]);
      setAnnTitle("");
      setAnnMessage("");
      pushToast({
        title: `Announcement ${created.announcement_reference} (${created.status})`,
        description: `${created.recipient_count} recipient(s) notified.`,
        tone: "success",
      });
      await loadInbox();
    } catch (err) {
      pushToast({
        title: "Announcement rejected",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleTogglePreference = async (
    key: keyof Omit<
      NotificationPreference,
      | "quiet_hours_start"
      | "quiet_hours_end"
      | "security_alerts_mandatory"
      | "email_configured"
      | "sms_configured"
      | "push_configured"
      | "phone_verified"
    >
  ) => {
    if (!prefs) return;
    setBusyAction(true);
    try {
      const updated = await updateNotificationPreferences({
        [key]: !prefs[key],
      });
      setPrefs(updated);
      pushToast({ title: "Preferences saved", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Update failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRunReminders = async () => {
    setBusyAction(true);
    try {
      const summary = await runReminderSweep({ include_camp_and_task_reminders: true });
      await Promise.all([loadInbox(), loadSecondary()]);
      pushToast({
        title: "Reminder Sweep Completed",
        description: `Sent: ${summary.sent_count}, Suppressed cancelled: ${summary.suppressed_cancelled_count}, Preference skipped: ${summary.skipped_preference_count}`,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Reminder sweep failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRequestPhoneVerification = async () => {
    setBusyAction(true);
    try {
      const result = await requestSmsPhoneVerification();
      pushToast({
        title: "Verification requested",
        description: result.message,
        tone: "info",
      });
    } catch (err) {
      pushToast({
        title: "Could not request verification",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmPhoneVerification = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusyAction(true);
    try {
      const result = await confirmSmsPhoneVerification(phoneCode);
      setPhoneCode("");
      await loadSecondary();
      pushToast({
        title: "Phone verified",
        description: result.message,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Phone verification failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-page-title">Communication Center</h1>
            <Badge
              tone={unreadCount > 0 ? "cyan" : "neutral"}
              label={`${unreadCount} Unread`}
            />
            <Badge
              tone={
                streamStatus === "connected"
                  ? "emerald"
                  : streamStatus === "reconnecting"
                    ? "amber"
                    : "neutral"
              }
              label={
                streamStatus === "connected"
                  ? "Live Stream Active"
                  : streamStatus === "reconnecting"
                    ? "Reconnecting Stream"
                    : "Polling Mode"
              }
            />
          </div>
          <p className="text-sm text-ink-secondary">
            Real-time notifications, camp announcements, automated reminder statuses, and
            channel preferences.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void Promise.all([loadInbox(), loadSecondary()])}
          >
            Refresh
          </Button>
          <Button
            size="sm"
            variant="secondary"
            leftIcon={<CheckCheck className="h-4 w-4" />}
            loading={busyAction}
            disabled={unreadCount === 0}
            onClick={() => void handleMarkAllRead()}
          >
            Mark All Read
          </Button>
        </div>
      </div>

      <Tabs
        layoutGroupId="central-comm-tabs"
        activeId={tab}
        onChange={(id) => setTab(id as CenterTab)}
        ariaLabel="Communication center views"
        tabs={[
          { id: "INBOX", label: `Inbox (${total})` },
          { id: "ANNOUNCEMENTS", label: `Announcements (${announcements.length})` },
          { id: "PREFERENCES", label: "Preferences" },
          { id: "DELIVERIES", label: `Delivery Log (${deliveries.length})` },
        ]}
      />

      {tab === "INBOX" && (
        <>
          <GlassCard className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Search Messages"
              placeholder="Title or body text..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <Select
              label="Category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as NotificationCategory | "");
                setPage(1);
              }}
              options={CATEGORY_OPTIONS}
            />
            <Select
              label="Priority"
              value={priority}
              onChange={(e) => {
                setPriority(e.target.value as NotificationPriority | "");
                setPage(1);
              }}
              options={PRIORITY_OPTIONS}
            />
            <Select
              label="Read State & Sort"
              value={`${readFilter}:${sortOrder}`}
              onChange={(e) => {
                const [r, s] = e.target.value.split(":");
                setReadFilter(r as "" | "unread" | "read");
                setSortOrder(s as "newest" | "oldest");
                setPage(1);
              }}
              options={[
                { value: ":newest", label: "All · Newest First" },
                { value: "unread:newest", label: "Unread Only · Newest" },
                { value: "read:newest", label: "Read Only · Newest" },
                { value: ":oldest", label: "All · Oldest First" },
              ]}
            />
            <Input
              label="From Date"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
            />
            <Input
              label="To Date"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
            />
            <div className="flex items-end pb-1 sm:col-span-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => {
                    setIncludeArchived(e.target.checked);
                    setPage(1);
                  }}
                />
                Include archived notifications
              </label>
            </div>
          </GlassCard>

          {loadingInbox ? (
            <div className="flex justify-center py-12">
              <Spinner size="lg" />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-5 w-5" />}
              title="No Notifications Match Filters"
              description="System alerts, appointment reminders, camp announcements, and prescriptions appear here in real time."
            />
          ) : (
            <div className="space-y-3">
              {items.map((n) => (
                <GlassCard
                  key={n.id}
                  className={`space-y-2.5 p-4 transition ${
                    n.priority === "CRITICAL"
                      ? "border-critical-crimson/50 bg-critical-crimson/10"
                      : n.is_read
                        ? "opacity-80"
                        : "border-neon-cyan/40 bg-neon-cyan/5"
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={PRIORITY_TONE[n.priority]} label={n.priority} />
                        <Badge tone="blue" label={n.category} />
                        {!n.is_read && <Badge tone="emerald" label="UNREAD" />}
                        <span className="font-mono text-xs text-ink-muted">
                          {new Date(n.created_at).toLocaleString()}
                        </span>
                      </div>
                      <h2 className="font-display text-sm font-semibold text-ink-primary">
                        {n.title}
                      </h2>
                      <p className="text-sm text-ink-secondary">{n.body}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {n.action_url && (
                        <Link href={n.action_url}>
                          <Button
                            size="sm"
                            variant="outline"
                            rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                          >
                            Open
                          </Button>
                        </Link>
                      )}
                      {!n.is_read && (
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                          onClick={() => void handleMarkRead(n.id)}
                        >
                          Mark Read
                        </Button>
                      )}
                      {!n.archived_at && (
                        <Button
                          size="sm"
                          variant="ghost"
                          leftIcon={<Archive className="h-3.5 w-3.5" />}
                          onClick={() => void handleArchive(n.id)}
                        >
                          Archive
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        leftIcon={<Trash2 className="h-3.5 w-3.5 text-rose-300" />}
                        onClick={() => void handleDelete(n.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                </GlassCard>
              ))}

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs text-ink-secondary">
                  <span>
                    Page {page} of {totalPages} ({total} total)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {tab === "ANNOUNCEMENTS" && (
        <div className="space-y-5">
          {canAuthorAnnouncements && (
            <GlassCard className="space-y-4 p-5">
              <div className="flex items-center gap-2">
                <Megaphone className="h-5 w-5 text-neon-cyan" />
                <h2 className="font-display text-base font-bold text-ink-primary">
                  Publish Authorized Camp Announcement
                </h2>
              </div>
              <form
                onSubmit={(e) => void handlePublishAnnouncement(e)}
                className="space-y-3"
              >
                <div className="grid gap-3 md:grid-cols-3">
                  <Input
                    label="Announcement Title"
                    required
                    placeholder="e.g. Gate A Reporting Instructions"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                  />
                  <Select
                    label="Target Audience"
                    value={annAudience}
                    onChange={(e) =>
                      setAnnAudience(e.target.value as AnnouncementAudience)
                    }
                    options={
                      roleMode === "ADMIN"
                        ? AUDIENCE_OPTIONS
                        : AUDIENCE_OPTIONS.filter((o) => o.value !== "PLATFORM_ALL")
                    }
                  />
                  <Select
                    label="Priority"
                    value={annPriority}
                    onChange={(e) =>
                      setAnnPriority(e.target.value as NotificationPriority)
                    }
                    options={PRIORITY_OPTIONS.filter((p) => p.value !== "")}
                  />
                </div>
                {annAudience !== "PLATFORM_ALL" && (
                  <Select
                    label="Target Health Camp"
                    value={annCampId}
                    onChange={(e) => setAnnCampId(e.target.value)}
                    options={
                      availableCamps.length > 0
                        ? availableCamps.map((c) => ({ value: c.id, label: c.title }))
                        : [{ value: "", label: "Select an assigned camp..." }]
                    }
                  />
                )}
                <Textarea
                  label="Announcement Message (Non-Clinical Operational Content Only)"
                  rows={3}
                  required
                  value={annMessage}
                  onChange={(e) => setAnnMessage(e.target.value)}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-ink-secondary">
                    <input
                      type="checkbox"
                      checked={annPublishNow}
                      onChange={(e) => setAnnPublishNow(e.target.checked)}
                    />
                    Publish immediately to verified recipients
                  </label>
                  <Button
                    type="submit"
                    size="sm"
                    loading={busyAction}
                    leftIcon={<Send className="h-4 w-4" />}
                  >
                    {annPublishNow ? "Publish Announcement" : "Save Draft Announcement"}
                  </Button>
                </div>
              </form>
            </GlassCard>
          )}

          {announcements.length === 0 ? (
            <EmptyState
              icon={<Megaphone className="h-5 w-5" />}
              title="No Announcements Yet"
              description="Official camp operational announcements targeted to your role appear here."
            />
          ) : (
            <div className="space-y-3">
              {announcements.map((a) => (
                <GlassCard key={a.id} className="space-y-2 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-cyan-300">
                        {a.announcement_reference}
                      </span>
                      <Badge tone={PRIORITY_TONE[a.priority]} label={a.priority} />
                      <Badge tone="blue" label={a.status} />
                      {a.camp_title && <Badge tone="emerald" label={a.camp_title} />}
                    </div>
                    {canAuthorAnnouncements && a.status === "DRAFT" && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={async () => {
                          await publishCampAnnouncement(a.id);
                          await loadSecondary();
                          pushToast({ title: "Announcement published", tone: "success" });
                        }}
                      >
                        Publish Now
                      </Button>
                    )}
                  </div>
                  <h3 className="font-display text-sm font-semibold text-ink-primary">
                    {a.title}
                  </h3>
                  <p className="text-sm text-ink-secondary">{a.message}</p>
                  <p className="text-xs text-ink-muted">
                    Author: {a.author_name ?? "Administrator"} · Audience:{" "}
                    {a.audience.replaceAll("_", " ")} · Delivered: {a.recipient_count}
                  </p>
                </GlassCard>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "PREFERENCES" && prefs && (
        <GlassCard className="space-y-5 p-5">
          <div className="flex items-center gap-2">
            <Settings2 className="h-5 w-5 text-neon-cyan" />
            <h2 className="font-display text-base font-bold text-ink-primary">
              Notification Preferences &amp; Delivery Channels
            </h2>
          </div>

          <Alert
            variant="info"
            title="Mandatory Security & Critical Alerts"
            description="Password resets, unauthorized access blocks, and critical safety notifications remain active permanently and cannot be disabled."
          />

          <div className="grid gap-3 md:grid-cols-2">
            {(
              [
                ["appointment_reminders", "Appointment Reminders (24h & 2h windows)"],
                ["camp_announcements", "Health Camp Announcements & Updates"],
                ["assignment_notifications", "Duty & Volunteer Task Assignments"],
                ["system_notifications", "Platform & System Summaries"],
                [
                  "email_enabled",
                  `Email Channel (${prefs.email_configured ? "Configured" : "Not configured on server"})`,
                ],
                [
                  "push_enabled",
                  `Web Push (${prefs.push_configured ? "Configured" : "Unconfigured"})`,
                ],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-deep-navy/70 p-3.5 text-sm"
              >
                <span className="text-ink-primary">{label}</span>
                <input
                  type="checkbox"
                  checked={prefs[key]}
                  disabled={busyAction}
                  onChange={() => void handleTogglePreference(key)}
                />
              </label>
            ))}
            {roleMode === "PATIENT" && (
              <>
                {(
                  [
                    ["sms_enabled", "SMS notifications"],
                    ["sms_reminders_enabled", "SMS reminders"],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-deep-navy/70 p-3.5 text-sm"
                  >
                    <span className="text-ink-primary">{label}</span>
                    <input
                      type="checkbox"
                      checked={prefs[key]}
                      disabled={busyAction || !prefs.sms_configured}
                      onChange={() => void handleTogglePreference(key)}
                    />
                  </label>
                ))}
                <div className="space-y-3 rounded-xl border border-white/10 bg-deep-navy/70 p-3.5">
                  <p className="text-sm text-ink-primary">
                    Phone verification:{" "}
                    {prefs.phone_verified ? "Verified" : "Not verified"}
                  </p>
                  {!prefs.phone_verified && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={busyAction}
                        disabled={!prefs.sms_configured}
                        onClick={() => void handleRequestPhoneVerification()}
                      >
                        Send verification code
                      </Button>
                      <form
                        className="flex flex-wrap gap-2"
                        onSubmit={(event) => void handleConfirmPhoneVerification(event)}
                      >
                        <Input
                          label="Phone verification code"
                          aria-label="Phone verification code"
                          inputMode="numeric"
                          maxLength={6}
                          pattern="[0-9]{6}"
                          required
                          value={phoneCode}
                          onChange={(event) => setPhoneCode(event.target.value)}
                        />
                        <Button size="sm" type="submit" loading={busyAction}>
                          Verify phone
                        </Button>
                      </form>
                    </>
                  )}
                  {!prefs.sms_configured && (
                    <p className="text-xs text-ink-muted">
                      SMS is not configured on this server.
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="flex flex-wrap gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-xs text-ink-secondary">
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-emerald-300" />
              Security Alerts: Always Enabled
            </span>
            <span>
              · Email Provider:{" "}
              {prefs.email_configured ? "Ready" : "Offline/Unconfigured"}
            </span>
            <span>· SMS Provider: {prefs.sms_configured ? "Ready" : "Unconfigured"}</span>
            <span>
              · Push Provider: {prefs.push_configured ? "Ready" : "Unconfigured"}
            </span>
          </div>
        </GlassCard>
      )}

      {tab === "DELIVERIES" && (
        <div className="space-y-4">
          {(roleMode === "ADMIN" || roleMode === "ORGANIZER") && (
            <GlassCard className="flex flex-wrap items-end gap-3 p-4">
              <label className="space-y-1 text-xs text-ink-secondary">
                Status
                <select
                  className="block rounded-lg border border-white/10 bg-deep-navy px-3 py-2 text-sm text-ink-primary"
                  value={deliveryStatus}
                  onChange={(event) => setDeliveryStatus(event.target.value)}
                >
                  <option value="">All statuses</option>
                  {[
                    "PENDING",
                    "PROCESSING",
                    "SENT",
                    "DELIVERED",
                    "FAILED",
                    "CANCELLED",
                  ].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs text-ink-secondary">
                Template
                <select
                  className="block rounded-lg border border-white/10 bg-deep-navy px-3 py-2 text-sm text-ink-primary"
                  value={deliveryTemplate}
                  onChange={(event) => setDeliveryTemplate(event.target.value)}
                >
                  <option value="">All templates</option>
                  {[
                    "patient_welcome",
                    "camp_registration",
                    "camp_reminder",
                    "camp_rescheduled",
                    "camp_cancelled",
                    "appointment_reminder",
                    "appointment_rescheduled",
                    "appointment_cancelled",
                  ].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <div className="space-y-1 text-xs text-ink-secondary">
                <Input
                  label="From"
                  type="date"
                  value={deliveryDateFrom}
                  onChange={(event) => setDeliveryDateFrom(event.target.value)}
                />
              </div>
              <div className="space-y-1 text-xs text-ink-secondary">
                <Input
                  label="To"
                  type="date"
                  value={deliveryDateTo}
                  onChange={(event) => setDeliveryDateTo(event.target.value)}
                />
              </div>
            </GlassCard>
          )}
          {canAuthorAnnouncements && (
            <GlassCard className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="font-semibold text-ink-primary">
                  Server-Side Reminder Scheduler
                </p>
                <p className="text-xs text-ink-secondary">
                  Dispatches due appointment (24h/2h), camp reporting, and volunteer task
                  reminders while suppressing cancelled bookings.
                </p>
              </div>
              <Button
                size="sm"
                variant="primary"
                loading={busyAction}
                leftIcon={<Radio className="h-4 w-4" />}
                onClick={() => void handleRunReminders()}
              >
                Run Reminder Sweep
              </Button>
            </GlassCard>
          )}

          {deliveries.length === 0 ? (
            <EmptyState
              icon={<Send className="h-5 w-5" />}
              title="No Delivery Attempts Recorded"
              description="Per-channel delivery lifecycles (In-App vs External Email) appear here."
            />
          ) : (
            <div className="space-y-2.5">
              {deliveries.map((d) => (
                <GlassCard
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="cyan" label={d.channel} />
                      <Badge
                        tone={
                          d.status === "DELIVERED" || d.status === "SENT"
                            ? "emerald"
                            : d.status === "FAILED"
                              ? "crimson"
                              : "amber"
                        }
                        label={d.status}
                      />
                      <span className="font-mono text-ink-primary">{d.event_type}</span>
                      {d.template_key && (
                        <span className="text-ink-secondary">{d.template_key}</span>
                      )}
                    </div>
                    <p className="text-ink-muted">
                      Attempts: {d.attempt_count} ·{" "}
                      {new Date(d.created_at).toLocaleString()}
                      {d.masked_recipient ? ` · ${d.masked_recipient}` : ""}
                      {d.failure_category ? ` · Failure: ${d.failure_category}` : ""}
                    </p>
                  </div>

                  {d.status === "FAILED" &&
                    d.channel !== "SMS" &&
                    roleMode !== "ADMIN" &&
                    roleMode !== "ORGANIZER" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<RotateCw className="h-3.5 w-3.5" />}
                        onClick={async () => {
                          await retryNotificationDelivery(d.id);
                          await loadSecondary();
                          pushToast({ title: "Delivery retry processed", tone: "info" });
                        }}
                      >
                        Retry
                      </Button>
                    )}
                </GlassCard>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
