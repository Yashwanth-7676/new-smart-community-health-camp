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
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Compass,
  FileHeart,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  QrCode,
  Settings,
  UserCircle,
  X,
} from "lucide-react";
import pulseMark from "@/assets/pulse-mark.svg";
import { useAuth } from "@/components/auth/AuthContext";
import { useToast } from "@/components/feedback/Toast";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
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
  const router = useRouter();
  const { user, logout } = useAuth();
  const { pushToast } = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const currentNav =
    PATIENT_NAV_ITEMS.find((item) => item.href === pathname) ??
    (pathname.startsWith("/dashboard/patient/camps/")
      ? PATIENT_NAV_ITEMS[1]
      : PATIENT_NAV_ITEMS[0]);

  useEffect(() => {
    fetchPatientOverview()
      .then((ov) => setUnreadCount(ov.unread_notifications))
      .catch(() => setUnreadCount(0));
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
        aria-label="Patient Navigation"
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
                  <span className="font-mono text-[10px] uppercase tracking-wider text-accent-mint">
                    Patient Portal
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
            {PATIENT_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.href !== "/dashboard/patient" &&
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
                        ? "border border-accent-mint/40 bg-accent-mint/15 text-accent-mint shadow-mint-glow"
                        : "border border-transparent text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                    )}
                  >
                    <span className="flex items-center gap-3 overflow-hidden">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    </span>
                    {!collapsed &&
                    item.href === "/dashboard/patient/notifications" &&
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
                aria-label="Open patient menu"
                variant="outline"
                size="sm"
                className="lg:hidden"
                icon={<Menu className="h-4 w-4" />}
                onClick={() => setMobileOpen(true)}
              />
              <div>
                <Breadcrumbs
                  items={[
                    { label: "Patient Portal", href: "/dashboard/patient" },
                    { label: currentNav.label },
                  ]}
                />
                <p className="font-display text-base font-bold text-ink-primary sm:text-lg">
                  {currentNav.label}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {user?.profile.patient_code ? (
                <span className="hidden rounded-full border border-accent-mint/30 bg-accent-mint/10 px-3 py-1 font-mono text-xs text-accent-mint sm:inline-flex">
                  {user.profile.patient_code}
                </span>
              ) : null}

              <Link
                href="/dashboard/patient/notifications"
                aria-label="Patient notifications"
                className="glass-control relative flex h-9 w-9 items-center justify-center rounded-xl text-ink-secondary transition hover:border-accent-mint/50 hover:text-accent-mint"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent-mint px-1 font-mono text-[10px] font-bold text-midnight">
                    {unreadCount}
                  </span>
                ) : null}
              </Link>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  className="glass-control flex h-9 items-center gap-2 rounded-xl px-2.5 text-xs font-medium text-ink-primary hover:border-neon-cyan/40"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-electric-blue text-[11px] font-bold text-white">
                    {user?.full_name?.slice(0, 1).toUpperCase() ?? "P"}
                  </span>
                  <span className="hidden max-w-[110px] truncate sm:inline">
                    {user?.full_name ?? "Patient"}
                  </span>
                </button>
                {profileOpen ? (
                  <div className="glass-modal absolute right-0 top-11 z-40 w-56 rounded-xl p-3 text-xs">
                    <p className="font-semibold text-ink-primary">{user?.full_name}</p>
                    <p className="truncate font-mono text-[11px] text-ink-muted">
                      {user?.email}
                    </p>
                    <div className="mt-2 border-t border-white/10 pt-2">
                      <Link
                        href="/dashboard/patient/profile"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-lg px-2 py-1.5 text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                      >
                        My Profile
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="mt-1 block w-full rounded-lg px-2 py-1.5 text-left text-rose-300 hover:bg-critical-crimson/15"
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 outline-none sm:p-6 lg:p-8"
        >
          {children}
        </main>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen ? (
          <div
            className="fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile patient navigation"
          >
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
              transition={{ duration: 0.22 }}
              className="glass-modal relative z-10 flex h-full w-72 flex-col justify-between p-4"
            >
              <div className="overflow-y-auto">
                <div className="mb-4 flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-neon-cyan">
                    Patient Health Portal
                  </span>
                  <IconButton
                    aria-label="Close menu"
                    variant="ghost"
                    size="sm"
                    icon={<X className="h-4 w-4" />}
                    onClick={() => setMobileOpen(false)}
                  />
                </div>
                <ul className="space-y-1">
                  {PATIENT_NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = pathname === item.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          className={cn(
                            "flex min-h-[40px] items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium",
                            active
                              ? "border border-accent-mint/40 bg-accent-mint/15 text-accent-mint"
                              : "text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                          )}
                        >
                          <Icon className="h-4 w-4" />
                          <span>{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex min-h-[42px] items-center gap-2 rounded-xl border border-critical-crimson/35 bg-critical-crimson/15 px-3 text-sm font-medium text-rose-200"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
