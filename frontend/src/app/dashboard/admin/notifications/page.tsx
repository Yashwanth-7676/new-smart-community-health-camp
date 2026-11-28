"use client";

import { useEffect, useState } from "react";
import {
  NotificationCenterWorkspace,
  type NotificationCampOption,
} from "@/components/notifications/NotificationCenterWorkspace";
import { fetchAdminCamps } from "@/services/admin.service";

export default function AdminNotificationsPage() {
  const [camps, setCamps] = useState<NotificationCampOption[]>([]);

  useEffect(() => {
    let active = true;
    fetchAdminCamps({ page: 1, page_size: 100 })
      .then((res) => {
        if (!active) return;
        setCamps(res.items.map((c) => ({ id: c.id, title: c.title })));
      })
      .catch(() => {
        // Camp selector falls back cleanly to empty list if unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  return <NotificationCenterWorkspace roleMode="ADMIN" availableCamps={camps} />;
}
