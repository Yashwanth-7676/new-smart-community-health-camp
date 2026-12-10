"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Bot,
  CalendarCheck,
  CalendarClock,
  FileHeart,
  LayoutDashboard,
  Pill,
  Settings,
  Stethoscope,
  Tent,
  UserCheck,
  UserCircle,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { PortalShell } from "@/components/layout/PortalShell";
import { fetchDoctorOverview } from "@/services/doctor.service";

export const DOCTOR_NAV_ITEMS = [
  { label: "Overview", href: "/dashboard/doctor", icon: LayoutDashboard },
  {
    label: "My Appointments",
    href: "/dashboard/doctor/appointments",
    icon: CalendarCheck,
  },
  { label: "Patient Workspace", href: "/dashboard/doctor/patients", icon: UserCheck },
  { label: "Consultations", href: "/dashboard/doctor/consultations", icon: Stethoscope },
  { label: "Prescriptions", href: "/dashboard/doctor/prescriptions", icon: Pill },
  { label: "Medical Records", href: "/dashboard/doctor/records", icon: FileHeart },
  { label: "My Health Camps", href: "/dashboard/doctor/camps", icon: Tent },
  { label: "Availability", href: "/dashboard/doctor/availability", icon: CalendarClock },
  { label: "My Analytics", href: "/dashboard/doctor/analytics", icon: BarChart3 },
  { label: "AI Assistant", href: "/dashboard/doctor/ai-assistant", icon: Bot },
  { label: "Notifications", href: "/dashboard/doctor/notifications", icon: Bell },
  { label: "My Profile", href: "/dashboard/doctor/profile", icon: UserCircle },
  { label: "Settings", href: "/dashboard/doctor/settings", icon: Settings },
] as const;

export function DoctorShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);
  const [availabilityStatus, setAvailabilityStatus] = useState("AVAILABLE");

  useEffect(() => {
    fetchDoctorOverview()
      .then((ov) => {
        setUnreadCount(ov.unread_notifications);
        setAvailabilityStatus(ov.availability_status);
      })
      .catch(() => undefined);
  }, [pathname]);

  const statusTone =
    availabilityStatus === "AVAILABLE"
      ? "mint"
      : availabilityStatus === "BUSY"
        ? "amber"
        : "neutral";

  return (
    <PortalShell
      roleLabel="Clinical Portal"
      breadcrumbRootLabel="Doctor"
      breadcrumbRootHref="/dashboard/doctor"
      navItems={DOCTOR_NAV_ITEMS}
      notificationsHref="/dashboard/doctor/notifications"
      unreadCount={unreadCount}
      profileLinks={[
        { label: "My Profile", href: "/dashboard/doctor/profile" },
        { label: "Settings", href: "/dashboard/doctor/settings" },
      ]}
      defaultAvatarLetter="D"
      defaultDisplayName="Doctor"
      logoutToastTitle="Doctor signed out"
      topRightExtra={
        <Badge
          label={availabilityStatus.replace("_", " ")}
          tone={statusTone}
          dot
          className="hidden sm:inline-flex"
        />
      }
    >
      {children}
    </PortalShell>
  );
}
