"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Bot,
  CalendarClock,
  ClipboardList,
  Compass,
  FileHeart,
  History,
  LayoutDashboard,
  Pill,
  QrCode,
  Settings,
  UserCircle,
} from "lucide-react";
import { PortalShell } from "@/components/layout/PortalShell";
import { fetchPatientOverview } from "@/services/patient.service";

export const PATIENT_NAV_ITEMS = [
  { label: "Overview", href: "/dashboard/patient", icon: LayoutDashboard },
  { label: "Find Health Camps", href: "/dashboard/patient/camps", icon: Compass },
  {
    label: "My Registrations",
    href: "/dashboard/patient/registrations",
    icon: ClipboardList,
  },
  {
    label: "Digital QR Pass",
    href: "/dashboard/patient/passes",
    icon: QrCode,
  },
  {
    label: "My Appointments",
    href: "/dashboard/patient/appointments",
    icon: CalendarClock,
  },
  { label: "Medical Records", href: "/dashboard/patient/records", icon: FileHeart },
  { label: "Prescriptions", href: "/dashboard/patient/prescriptions", icon: Pill },
  { label: "Health History", href: "/dashboard/patient/history", icon: History },
  { label: "Activity Analytics", href: "/dashboard/patient/analytics", icon: BarChart3 },
  { label: "AI Assistant", href: "/dashboard/patient/ai-assistant", icon: Bot },
  { label: "Notifications", href: "/dashboard/patient/notifications", icon: Bell },
  { label: "My Profile", href: "/dashboard/patient/profile", icon: UserCircle },
  { label: "Settings", href: "/dashboard/patient/settings", icon: Settings },
] as const;

export function PatientShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    fetchPatientOverview()
      .then((ov) => setUnreadCount(ov.unread_notifications))
      .catch(() => setUnreadCount(0));
  }, [pathname]);

  return (
    <PortalShell
      roleLabel="Patient Portal"
      breadcrumbRootLabel="Patient"
      breadcrumbRootHref="/dashboard/patient"
      navItems={PATIENT_NAV_ITEMS}
      notificationsHref="/dashboard/patient/notifications"
      unreadCount={unreadCount}
      profileLinks={[
        { label: "My Profile", href: "/dashboard/patient/profile" },
        { label: "Settings", href: "/dashboard/patient/settings" },
      ]}
      defaultAvatarLetter="P"
      defaultDisplayName="Patient"
    >
      {children}
    </PortalShell>
  );
}
