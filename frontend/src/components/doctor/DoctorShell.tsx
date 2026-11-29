"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  Bell,
  Bot,
  CalendarCheck,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  FileHeart,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  Settings,
  Stethoscope,
  Tent,
  UserCheck,
  UserCircle,
  X,
} from "lucide-react";
import pulseMark from "@/assets/pulse-mark.svg";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { useToast } from "@/components/feedback/Toast";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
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
  const router = useRouter();
  const { user, logout } = useAuth();
  const { pushToast } = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [availabilityStatus, setAvailabilityStatus] = useState("AVAILABLE");

  const currentNav =
    DOCTOR_NAV_ITEMS.find((item) => item.href === pathname) ??
    DOCTOR_NAV_ITEMS.find(
      (item) => item.href !== "/dashboard/doctor" && pathname.startsWith(`${item.href}/`)
    ) ??
    DOCTOR_NAV_ITEMS[0];

  useEffect(() => {
    fetchDoctorOverview()
      .then((ov) => {
        setUnreadCount(ov.unread_notifications);
        setAvailabilityStatus(ov.availability_status);
      })
      .catch(() => {
        setUnreadCount(0);
      });
  }, [pathname]);

  const handleLogout = async () => {
    await logout();
    pushToast({ title: "Signed out securely", tone: "info" });
    router.push("/auth/login");
  };

  return (
    <div className="flex min-h-screen bg-midnight/65 text-ink-primary">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Doctor Clinical Navigation"
        className={cn(
          "glass-sidebar sticky top-0 hidden h-screen shrink-0 flex-col justify-between border-r border-white/10 transition-all duration-300 lg:flex",
          collapsed ? "w-20" : "w-64"
        )}
      >
        <div className="flex flex-col overflow-y-auto p-3">
          <div className="mb-4 flex items-center justify-between gap-2 px-1.5 pt-1">
            <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
              <Image src={pulseMark} alt="PulseCamp Health" width={32} height={32} />
              {!collapsed ? (
                <div className="flex flex-col">
                  <span className="truncate font-display text-sm font-bold text-ink-primary">
                    PulseCamp
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-neon-cyan">
                    Doctor Workspace
                  </span>
                </div>
              ) : null}
            </Link>

            <IconButton
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              variant="ghost"
              size="sm"
              icon={
                collapsed ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )
              }
              onClick={() => setCollapsed((c) => !c)}
            />
          </div>

          <ul className="space-y-1">
            {DOCTOR_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.href !== "/dashboard/doctor" &&
                  pathname.startsWith(`${item.href}/`));
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-[40px] items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-all sm:text-sm",
                      active
                        ? "border border-neon-cyan/35 bg-neon-cyan/10 text-neon-cyan shadow-cyan-glow"
                        : "border border-transparent text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                    )}
                  >
                    <span className="flex items-center gap-3 overflow-hidden">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    </span>
                    {!collapsed &&
                    item.href === "/dashboard/doctor/notifications" &&
                    unreadCount > 0 ? (
                      <span className="rounded-full bg-neon-cyan px-1.5 py-0.5 font-mono text-[10px] font-bold text-midnight">
                        {unreadCount}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="border-t border-white/10 p-3">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-critical-crimson/15"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed ? <span>Sign Out</span> : null}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="glass-nav sticky top-0 z-30 border-b border-white/10 px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <IconButton
                aria-label="Open doctor menu"
                variant="outline"
                size="sm"
                className="lg:hidden"
                icon={<Menu className="h-4 w-4" />}
                onClick={() => setMobileOpen(true)}
              />
              <div>
                <Breadcrumbs
                  items={[
                    { label: "Doctor Workspace", href: "/dashboard/doctor" },
                    { label: currentNav.label },
                  ]}
                />
                <p className="font-display text-base font-bold text-ink-primary sm:text-lg">
                  {currentNav.label}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="hidden sm:block">
                <Badge
                  tone={
                    availabilityStatus === "AVAILABLE"
                      ? "emerald"
                      : availabilityStatus === "IN_CONSULTATION"
                        ? "cyan"
                        : "amber"
                  }
                  label={availabilityStatus.replace("_", " ")}
                  dot
                />
              </div>

              <Link
                href="/dashboard/doctor/notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-ink-secondary transition hover:border-neon-cyan/40 hover:text-neon-cyan"
                aria-label="Doctor notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-neon-cyan px-1 font-mono text-[10px] font-bold text-midnight">
                    {unreadCount}
                  </span>
                ) : null}
              </Link>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((p) => !p)}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-left transition hover:border-neon-cyan/40"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-neon-cyan/15 font-mono text-xs font-bold text-neon-cyan">
                    {user?.full_name?.[0]?.toUpperCase() ?? "D"}
                  </div>
                  <div className="hidden md:block">
                    <p className="text-xs font-semibold text-ink-primary">
                      {user?.full_name ?? "Doctor"}
                    </p>
                    <p className="font-mono text-[10px] text-neon-cyan">
                      {user?.profile.license_number ?? "Verified MD"}
                    </p>
                  </div>
                </button>

                {profileOpen ? (
                  <div className="glass-modal absolute right-0 mt-2 w-56 rounded-2xl p-2 shadow-2xl">
                    <div className="border-b border-white/10 px-3 py-2">
                      <p className="truncate text-xs font-semibold text-ink-primary">
                        {user?.full_name}
                      </p>
                      <p className="truncate text-[11px] text-ink-muted">{user?.email}</p>
                    </div>
                    <Link
                      href="/dashboard/doctor/profile"
                      onClick={() => setProfileOpen(false)}
                      className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                    >
                      <UserCircle className="h-3.5 w-3.5" />
                      Doctor Profile
                    </Link>
                    <Link
                      href="/dashboard/doctor/availability"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                    >
                      <CalendarClock className="h-3.5 w-3.5" />
                      Availability
                    </Link>
                    <Link
                      href="/dashboard/doctor/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                    >
                      <Settings className="h-3.5 w-3.5" />
                      Settings
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        void handleLogout();
                      }}
                      className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs text-rose-300 hover:bg-critical-crimson/15"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
        >
          {children}
        </main>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.2 }}
              className="glass-sidebar relative z-10 flex h-full w-72 flex-col justify-between p-4"
            >
              <div className="overflow-y-auto">
                <div className="mb-4 flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-ink-primary">
                    Doctor Workspace
                  </span>
                  <IconButton
                    aria-label="Close doctor menu"
                    variant="ghost"
                    size="sm"
                    icon={<X className="h-4 w-4" />}
                    onClick={() => setMobileOpen(false)}
                  />
                </div>
                <ul className="space-y-1">
                  {DOCTOR_NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = pathname === item.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          className={cn(
                            "flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium",
                            active
                              ? "border border-neon-cyan/35 bg-neon-cyan/10 text-neon-cyan"
                              : "text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                          )}
                        >
                          <span className="flex items-center gap-3">
                            <Icon className="h-4 w-4" />
                            {item.label}
                          </span>
                          {item.href === "/dashboard/doctor/notifications" &&
                          unreadCount > 0 ? (
                            <span className="rounded-full bg-neon-cyan px-1.5 py-0.5 font-mono text-[10px] font-bold text-midnight">
                              {unreadCount}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-300 hover:bg-critical-crimson/15"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
