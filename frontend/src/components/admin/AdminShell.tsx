"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  HeartHandshake,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Stethoscope,
  Tent,
  Users,
  X,
} from "lucide-react";
import pulseMark from "@/assets/pulse-mark.svg";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { useToast } from "@/components/feedback/Toast";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { fetchAdminOverview, searchAdminGlobal } from "@/services/admin.service";
import type { GlobalSearchResponse } from "@/types/auth";

export const ADMIN_NAV_ITEMS = [
  { label: "Overview", href: "/dashboard/admin", icon: LayoutDashboard },
  { label: "Camp Operations", href: "/dashboard/admin/operations", icon: Layers },
  { label: "Check-In Monitor", href: "/dashboard/admin/checkin", icon: QrCode },
  { label: "Health Camps", href: "/dashboard/admin/camps", icon: Tent },
  { label: "Patients", href: "/dashboard/admin/patients", icon: Users },
  { label: "Doctors", href: "/dashboard/admin/doctors", icon: Stethoscope },
  { label: "Organizers", href: "/dashboard/admin/organizers", icon: Building2 },
  { label: "Volunteers", href: "/dashboard/admin/volunteers", icon: HeartHandshake },
  { label: "Appointments", href: "/dashboard/admin/appointments", icon: CalendarClock },
  {
    label: "Medical Operations",
    href: "/dashboard/admin/medical-operations",
    icon: ShieldCheck,
  },
  { label: "Reports & Analytics", href: "/dashboard/admin/analytics", icon: BarChart3 },
  { label: "AI Assistant", href: "/dashboard/admin/ai-assistant", icon: Bot },
  { label: "Notifications", href: "/dashboard/admin/notifications", icon: Bell },
  { label: "Activity Logs", href: "/dashboard/admin/activity-logs", icon: Activity },
  { label: "Settings", href: "/dashboard/admin/settings", icon: Settings },
] as const;

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { pushToast } = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const [unreadCount, setUnreadCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<GlobalSearchResponse | null>(null);

  const currentNav =
    ADMIN_NAV_ITEMS.find((item) => item.href === pathname) ?? ADMIN_NAV_ITEMS[0];

  const todayLabel = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date());

  useEffect(() => {
    fetchAdminOverview()
      .then((ov) => setUnreadCount(ov.unread_notifications))
      .catch(() => setUnreadCount(0));
  }, [pathname]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      searchAdminGlobal(trimmed)
        .then(setSearchResults)
        .catch(() => setSearchResults(null));
    }, 240);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleLogout = async () => {
    await logout();
    pushToast({ title: "Administrator signed out", tone: "info" });
    router.push("/auth/login");
  };

  return (
    <div className="flex min-h-screen bg-midnight/65 text-ink-primary">
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Admin Navigation"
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
                  <span className="font-mono text-[10px] uppercase tracking-wider text-violet-300">
                    Admin Core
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
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-[40px] items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-all sm:text-sm",
                      active
                        ? "border border-accent-violet/40 bg-accent-violet/15 text-violet-200 shadow-violet-glow"
                        : "border border-transparent text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                    )}
                  >
                    <span className="flex items-center gap-3 overflow-hidden">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    </span>
                    {!collapsed &&
                    item.href === "/dashboard/admin/notifications" &&
                    unreadCount > 0 ? (
                      <span className="rounded-full bg-accent-violet px-1.5 py-0.5 font-mono text-[10px] font-bold text-midnight">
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

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Command Bar */}
        <header className="glass-nav sticky top-0 z-30 border-b border-white/10 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <IconButton
                aria-label="Open admin menu"
                variant="outline"
                size="sm"
                className="lg:hidden"
                icon={<Menu className="h-4 w-4" />}
                onClick={() => setMobileOpen(true)}
              />
              <div>
                <Breadcrumbs
                  items={[
                    { label: "Admin", href: "/dashboard/admin" },
                    { label: currentNav.label },
                  ]}
                />
                <p className="font-display text-base font-bold text-ink-primary sm:text-lg">
                  {currentNav.label}
                </p>
              </div>
            </div>

            {/* Global Search */}
            <div className="relative order-3 w-full md:order-2 md:w-72 lg:w-80">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
                aria-label="Global admin search"
                placeholder="Search camps, patients, doctors..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="glass-control h-9 w-full rounded-xl pl-9 pr-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-neon-cyan focus:outline-none"
              />
              {searchResults && searchQuery.trim().length >= 2 ? (
                <div className="glass-modal absolute left-0 right-0 top-11 z-40 rounded-xl p-2">
                  {searchResults.hits.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-ink-muted">
                      No matching records found.
                    </p>
                  ) : (
                    <ul className="max-h-64 space-y-1 overflow-y-auto">
                      {searchResults.hits.map((hit) => (
                        <li key={`${hit.kind}-${hit.id}`}>
                          <Link
                            href={hit.href}
                            onClick={() => {
                              setSearchQuery("");
                              setSearchResults(null);
                            }}
                            className="flex items-center justify-between rounded-lg px-3 py-2 text-xs transition hover:bg-white/5"
                          >
                            <div>
                              <p className="font-semibold text-ink-primary">
                                {hit.title}
                              </p>
                              <p className="text-[11px] text-ink-muted">{hit.subtitle}</p>
                            </div>
                            <Badge label={hit.kind} tone="cyan" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            {/* Right Telemetry Controls */}
            <div className="order-2 flex items-center gap-2 md:order-3">
              <span className="hidden font-mono text-[11px] text-ink-muted xl:inline">
                {todayLabel}
              </span>

              {/* Quick Action Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setQuickOpen((v) => !v)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-neon-cyan/40 bg-electric-blue/25 px-3 text-xs font-semibold text-neon-cyan transition hover:bg-electric-blue/40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Quick Actions</span>
                </button>
                {quickOpen ? (
                  <div className="glass-modal absolute right-0 top-11 z-40 w-52 rounded-xl p-2 text-xs">
                    <Link
                      href="/dashboard/admin/camps?create=1"
                      onClick={() => setQuickOpen(false)}
                      className="block rounded-lg px-3 py-2 text-ink-primary hover:bg-white/5"
                    >
                      + Create Health Camp
                    </Link>
                    <Link
                      href="/dashboard/admin/medical-operations"
                      onClick={() => setQuickOpen(false)}
                      className="block rounded-lg px-3 py-2 text-ink-primary hover:bg-white/5"
                    >
                      Review Approval Center
                    </Link>
                    <Link
                      href="/dashboard/admin/analytics"
                      onClick={() => setQuickOpen(false)}
                      className="block rounded-lg px-3 py-2 text-ink-primary hover:bg-white/5"
                    >
                      Open Analytics Reports
                    </Link>
                  </div>
                ) : null}
              </div>

              {/* Notifications Link */}
              <Link
                href="/dashboard/admin/notifications"
                aria-label="Notifications center"
                className="glass-control relative flex h-9 w-9 items-center justify-center rounded-xl text-ink-secondary transition hover:border-neon-cyan/50 hover:text-neon-cyan"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-neon-cyan px-1 font-mono text-[10px] font-bold text-midnight">
                    {unreadCount}
                  </span>
                ) : null}
              </Link>

              {/* Profile Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  className="glass-control flex h-9 items-center gap-2 rounded-xl px-2.5 text-xs font-medium text-ink-primary hover:border-neon-cyan/40"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-electric-blue text-[11px] font-bold text-white">
                    {user?.full_name?.slice(0, 1).toUpperCase() ?? "A"}
                  </span>
                  <span className="hidden max-w-[100px] truncate sm:inline">
                    {user?.full_name ?? "Admin"}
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
                        href="/dashboard/admin/settings"
                        onClick={() => setProfileOpen(false)}
                        className="block rounded-lg px-2 py-1.5 text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                      >
                        Platform Settings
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

        {/* Page Body */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 outline-none sm:p-6 lg:p-8"
        >
          {children}
        </main>
      </div>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen ? (
          <div
            className="fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile admin navigation"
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
                  <span className="font-display text-sm font-bold text-violet-300">
                    PulseCamp Admin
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
                  {ADMIN_NAV_ITEMS.map((item) => {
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
                              ? "border border-accent-violet/40 bg-accent-violet/15 text-violet-200"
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
