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
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Compass,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  QrCode,
  Settings,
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
  const router = useRouter();
  const { user, logout } = useAuth();
  const { pushToast } = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const activeNav =
    [...VOLUNTEER_NAV_ITEMS]
      .sort((a, b) => b.href.length - a.href.length)
      .find(
        (item) =>
          pathname === item.href ||
          (item.href !== "/dashboard/volunteer" && pathname.startsWith(`${item.href}/`))
      ) ?? VOLUNTEER_NAV_ITEMS[0];

  useEffect(() => {
    fetchVolunteerOverview()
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
        aria-label="Volunteer Navigation"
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
                  <span className="font-mono text-[10px] uppercase tracking-wider text-rose-300">
                    Field Operations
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
            {VOLUNTEER_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeNav.href === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-[44px] items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-all sm:text-sm",
                      active
                        ? "border border-accent-coral/40 bg-accent-coral/15 text-rose-200 shadow-coral-glow"
                        : "border border-transparent text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                    )}
                  >
                    <span className="flex items-center gap-3 overflow-hidden">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    </span>
                    {!collapsed &&
                    item.href === "/dashboard/volunteer/notifications" &&
                    unreadCount > 0 ? (
                      <span className="rounded-full bg-accent-coral px-1.5 py-0.5 font-mono text-[10px] font-bold text-midnight">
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
                aria-label="Open volunteer menu"
                variant="outline"
                size="sm"
                className="lg:hidden"
                icon={<Menu className="h-4 w-4" />}
                onClick={() => setMobileOpen(true)}
              />
              <div>
                <Breadcrumbs
                  items={[
                    { label: "Volunteer Portal", href: "/dashboard/volunteer" },
                    { label: activeNav.label },
                  ]}
                />
                <p className="font-display text-base font-bold text-ink-primary sm:text-lg">
                  {activeNav.label}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <div className="hidden sm:block">
                <Badge tone="mint" label="ACTIVE VOLUNTEER" dot />
              </div>

              <Link
                href="/dashboard/volunteer/notifications"
                className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-ink-secondary transition hover:border-accent-coral/45 hover:text-rose-200"
                aria-label="Volunteer notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-accent-coral px-1 font-mono text-[10px] font-bold text-midnight">
                    {unreadCount}
                  </span>
                ) : null}
              </Link>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((p) => !p)}
                  className="flex min-h-[40px] items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-left transition hover:border-accent-coral/45"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-accent-coral/15 font-mono text-xs font-bold text-rose-200">
                    {user?.full_name?.[0]?.toUpperCase() ?? "V"}
                  </div>
                  <div className="hidden md:block">
                    <p className="text-xs font-semibold text-ink-primary">
                      {user?.full_name ?? "Volunteer"}
                    </p>
                    <p className="font-mono text-[10px] text-rose-300">
                      {user?.profile.availability ?? "Active Field"}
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
                      href="/dashboard/volunteer/profile"
                      onClick={() => setProfileOpen(false)}
                      className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                    >
                      <UserCircle className="h-3.5 w-3.5" />
                      My Profile
                    </Link>
                    <Link
                      href="/dashboard/volunteer/settings"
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
                    Field Operations
                  </span>
                  <IconButton
                    aria-label="Close volunteer menu"
                    variant="ghost"
                    size="sm"
                    icon={<X className="h-4 w-4" />}
                    onClick={() => setMobileOpen(false)}
                  />
                </div>
                <ul className="space-y-1">
                  {VOLUNTEER_NAV_ITEMS.map((item) => {
                    const Icon = item.icon;
                    const active = activeNav.href === item.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          className={cn(
                            "flex min-h-[44px] items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium",
                            active
                              ? "border border-accent-coral/40 bg-accent-coral/15 text-rose-200"
                              : "text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                          )}
                        >
                          <span className="flex items-center gap-3">
                            <Icon className="h-4 w-4" />
                            {item.label}
                          </span>
                          {item.href === "/dashboard/volunteer/notifications" &&
                          unreadCount > 0 ? (
                            <span className="rounded-full bg-accent-coral px-1.5 py-0.5 font-mono text-[10px] font-bold text-midnight">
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
