"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchOrganizerNotifications,
  markAllOrganizerNotificationsRead,
  markOrganizerNotificationRead,
} from "@/services/organizer.service";
import type { NotificationCategory, NotificationItem } from "@/types/auth";

type FilterCategory =
  "" | Extract<NotificationCategory, "CAMP" | "APPOINTMENT" | "APPROVAL" | "SYSTEM">;

const CATEGORY_TABS: { id: FilterCategory; label: string }[] = [
  { id: "", label: "All" },
  { id: "CAMP", label: "Camps" },
  { id: "APPOINTMENT", label: "Appointments" },
  { id: "APPROVAL", label: "Approvals" },
  { id: "SYSTEM", label: "System" },
];

export default function OrganizerNotificationsPage() {
  const { pushToast } = useToast();
  const [category, setCategory] = useState<FilterCategory>("");
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchOrganizerNotifications(category);
      setItems(data.items);
      setUnreadCount(data.unread_count);
    } catch (err) {
      pushToast({
        title: "Failed to load notifications",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [category, pushToast]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    try {
      await markOrganizerNotificationRead(id);
      setItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, is_read: true } : item))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      pushToast({
        title: "Could not mark read",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await markAllOrganizerNotificationsRead();
      setItems((prev) => prev.map((item) => ({ ...item, is_read: true })));
      setUnreadCount(0);
      pushToast({ title: "All notifications marked as read", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Action failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-page-title">Operational Notifications</h1>
            <Badge
              tone={unreadCount > 0 ? "cyan" : "neutral"}
              label={`${unreadCount} Unread`}
            />
          </div>
          <p className="text-sm text-ink-secondary">
            Camp approvals, roster updates, schedule alerts, and administrative messages.
          </p>
        </div>

        <Button
          size="sm"
          variant="secondary"
          leftIcon={<CheckCheck className="h-4 w-4" />}
          loading={markingAll}
          disabled={unreadCount === 0}
          onClick={handleMarkAllRead}
        >
          Mark All as Read
        </Button>
      </div>

      <Tabs
        layoutGroupId="organizer-notif-tabs"
        activeId={category}
        onChange={(id) => setCategory(id as FilterCategory)}
        ariaLabel="Organizer notification categories"
        tabs={CATEGORY_TABS}
      />

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="No Notifications"
          description="You are caught up. Camp operations and staff alerts will appear here."
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <GlassCard
              key={item.id}
              className={`p-4 transition-colors ${
                item.is_read ? "opacity-80" : "border-neon-cyan/35 bg-neon-cyan/5"
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {!item.is_read ? (
                      <span
                        className="h-2 w-2 rounded-full bg-neon-cyan"
                        aria-label="Unread"
                      />
                    ) : null}
                    <h2 className="font-display text-sm font-bold text-ink-primary">
                      {item.title}
                    </h2>
                    <Badge tone="blue" label={item.category} />
                  </div>
                  <p className="text-sm text-ink-secondary">{item.body}</p>
                  <p className="text-xs text-ink-muted">
                    {new Date(item.created_at).toLocaleString()}
                  </p>
                </div>

                {!item.is_read ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    leftIcon={<CheckCircle2 className="h-4 w-4" />}
                    onClick={() => handleMarkRead(item.id)}
                  >
                    Mark Read
                  </Button>
                ) : (
                  <Badge tone="neutral" label="Read" />
                )}
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
