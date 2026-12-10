"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Bot,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  Compass,
  LayoutDashboard,
  MapPin,
  QrCode,
  Settings,
  UserCheck,
  UserCircle,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { PortalShell } from "@/components/layout/PortalShell";
import { fetchVolunteerOverview } from "@/services/volunteer.service";

export const VOLUNTEER_NAV_ITEMS = [
  { label: "Overview", href: "/dashboard/volunteer", icon: LayoutDashboard },
  {
    label: "My Assignments",
    href: "/dashboard/volunteer/assignments",
    icon: Compass,
  },
  {
    label: "Camp Schedule",
    href: "/dashboard/volunteer/schedule",
    icon: CalendarClock,
  },
  { label: "My Tasks", href: "/dashboard/volunteer/tasks", icon: CheckSquare },
  { label: "QR Check-In", href: "/dashboard/volunteer/checkin", icon: QrCode },
  { label: "Attendance", href: "/dashboard/volunteer/attendance", icon: ClipboardCheck },
  {
    label: "Registration Assistance",
    href: "/dashboard/volunteer/registration-assistance",
    icon: UserCheck,
  },
  { label: "Camp Information", href: "/dashboard/volunteer/camp-info", icon: MapPin },
  { label: "My Analytics", href: "/dashboard/volunteer/analytics", icon: BarChart3 },
  { label: "AI Assistant", href: "/dashboard/volunteer/ai-assistant", icon: Bot },
  { label: "Notifications", href: "/dashboard/volunteer/notifications", icon: Bell },
  { label: "My Profile", href: "/dashboard/volunteer/profile", icon: UserCircle },
  { label: "Settings", href: "/dashboard/volunteer/settings", icon: Settings },
] as const;

export function VolunteerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    fetchVolunteerOverview()
      .then((ov) => setUnreadCount(ov.unread_notifications))
      .catch(() => setUnreadCount(0));
  }, [pathname]);

  return (
    <PortalShell
      roleLabel="Volunteer Portal"
      breadcrumbRootLabel="Volunteer"
      breadcrumbRootHref="/dashboard/volunteer"
      navItems={VOLUNTEER_NAV_ITEMS}
      notificationsHref="/dashboard/volunteer/notifications"
      unreadCount={unreadCount}
      profileLinks={[
        { label: "My Profile", href: "/dashboard/volunteer/profile" },
        { label: "Settings", href: "/dashboard/volunteer/settings" },
      ]}
      defaultAvatarLetter="V"
      defaultDisplayName="Volunteer"
      topRightExtra={
        <Badge label="Field Support" tone="mint" dot className="hidden sm:inline-flex" />
      }
    >
      {children}
    </PortalShell>
  );
}
