"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Bot,
  Building2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  HandHelping,
  Layers,
  LayoutDashboard,
  MapPin,
  PlusCircle,
  QrCode,
  Settings,
  Stethoscope,
  Tent,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { PortalShell } from "@/components/layout/PortalShell";
import { fetchOrganizerOverview } from "@/services/organizer.service";

export const ORGANIZER_NAV_ITEMS = [
  { label: "Overview", href: "/dashboard/organizer", icon: LayoutDashboard },
  { label: "Camp Operations", href: "/dashboard/organizer/operations", icon: Layers },
  { label: "My Health Camps", href: "/dashboard/organizer/camps", icon: Tent },
  { label: "Create Camp", href: "/dashboard/organizer/camps/new", icon: PlusCircle },
  { label: "Camp Locations", href: "/dashboard/organizer/locations", icon: MapPin },
  {
    label: "Doctor Coordination",
    href: "/dashboard/organizer/doctors",
    icon: Stethoscope,
  },
  {
    label: "Volunteer Management",
    href: "/dashboard/organizer/volunteers",
    icon: HandHelping,
  },
  {
    label: "Patient Registrations",
    href: "/dashboard/organizer/registrations",
    icon: ClipboardList,
  },
  { label: "QR Check-In & Queue", href: "/dashboard/organizer/checkin", icon: QrCode },
  { label: "Attendance", href: "/dashboard/organizer/attendance", icon: ClipboardCheck },
  { label: "Camp Schedule", href: "/dashboard/organizer/schedule", icon: CalendarClock },
  {
    label: "Analytics & Reports",
    href: "/dashboard/organizer/analytics",
    icon: BarChart3,
  },
  { label: "AI Assistant", href: "/dashboard/organizer/ai-assistant", icon: Bot },
  { label: "Notifications", href: "/dashboard/organizer/notifications", icon: Bell },
  {
    label: "Organization Profile",
    href: "/dashboard/organizer/profile",
    icon: Building2,
  },
  { label: "Settings", href: "/dashboard/organizer/settings", icon: Settings },
] as const;

export function OrganizerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    fetchOrganizerOverview()
      .then((ov) => setUnreadCount(ov.unread_notifications))
      .catch(() => setUnreadCount(0));
  }, [pathname]);

  return (
    <PortalShell
      roleLabel="Organizer Portal"
      breadcrumbRootLabel="Organizer"
      breadcrumbRootHref="/dashboard/organizer"
      navItems={ORGANIZER_NAV_ITEMS}
      notificationsHref="/dashboard/organizer/notifications"
      unreadCount={unreadCount}
      profileLinks={[
        { label: "Organization Profile", href: "/dashboard/organizer/profile" },
        { label: "Settings", href: "/dashboard/organizer/settings" },
      ]}
      defaultAvatarLetter="O"
      defaultDisplayName="Organizer"
      topRightExtra={
        <Badge
          label="Camp Operations"
          tone="amber"
          dot
          className="hidden sm:inline-flex"
        />
      }
    >
      {children}
    </PortalShell>
  );
}
