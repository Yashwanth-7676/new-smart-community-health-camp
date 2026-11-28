"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Tabs, type TabOption } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  fetchAdminNotifications,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
} from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type { NotificationCategory, NotificationItem } from "@/types/auth";

const CATEGORY_TABS: TabOption[] = [
  { id: "ALL", label: "All" },
  { id: "APPROVAL", label: "Approvals" },
  { id: "CAMP", label: "Camps" },
  { id: "SYSTEM", label: "System" },
  { id: "SECURITY", label: "Security" },
];

export default function AdminNotificationsPage() {
  const { pushToast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [category, setCategory] = useState<NotificationCategory | "ALL">("ALL");
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminNotifications(category === "ALL" ? "" : category);
      setItems(res.items);
      setUnreadCount(res.unread_count);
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
      await markAdminNotificationRead(id);
      await loadNotifications();
    } catch (err) {
      pushToast({
        title: "Update failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleMarkAll = async () => {
    try {
      await markAllAdminNotificationsRead();
      pushToast({ title: "All notifications marked as read", tone: "success" });
      await loadNotifications();
    } catch (err) {
      pushToast({
        title: "Action failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-page-title">Notification Center</h1>
            <Badge label={`${unreadCount} Unread`} tone="cyan" dot />
          </div>
          <p className="text-sm text-ink-secondary">
            Credential application alerts, camp milestones, and security notices.
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          disabled={unreadCount === 0}
          leftIcon={<CheckCheck className="h-4 w-4" />}
          onClick={() => void handleMarkAll()}
        >
          Mark All as Read
        </Button>
      </div>

      <Tabs
        tabs={CATEGORY_TABS}
        activeId={category}
        onChange={(id) => setCategory(id as NotificationCategory | "ALL")}
        layoutGroupId="notif-cat-tabs"
      />

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="No Notifications"
          description="You are caught up across all administrative categories."
        />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <GlassCard
              key={n.id}
              variant={n.is_read ? "subtle" : "floating"}
              className="flex flex-wrap items-start justify-between gap-4 p-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge label={n.category} tone="blue" />
                  {!n.is_read ? <Badge label="Unread" tone="cyan" dot /> : null}
                  <span className="font-mono text-[11px] text-ink-muted">
                    {new Date(n.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="font-semibold text-ink-primary">{n.title}</p>
                <p className="text-sm text-ink-secondary">{n.body}</p>
              </div>
              {!n.is_read ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleMarkRead(n.id)}
                >
                  Mark Read
                </Button>
              ) : null}
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
