"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
  type LucideIcon,
} from "lucide-react";
import pulseMark from "@/assets/pulse-mark.svg";
import { useAuth } from "@/components/auth/AuthContext";
import { Alert } from "@/components/feedback/Alert";
import { useToast } from "@/components/feedback/Toast";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";

export interface PortalNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

interface PortalShellProps {
  roleLabel: string;
  breadcrumbRootLabel: string;
  breadcrumbRootHref: string;
  navItems: readonly PortalNavItem[];
  notificationsHref: string;
  unreadCount?: number;
  profileLinks?: { label: string; href: string }[];
  defaultAvatarLetter?: string;
  defaultDisplayName?: string;
  logoutToastTitle?: string;
  topCenterSlot?: ReactNode;
  topRightExtra?: ReactNode;
  children: ReactNode;
}

export function PortalShell({
  roleLabel,
  breadcrumbRootLabel,
  breadcrumbRootHref,
  navItems,
  notificationsHref,
  unreadCount = 0,
  profileLinks = [],
  defaultAvatarLetter = "U",
  defaultDisplayName = "Member",
  logoutToastTitle = "Signed out securely",
  topCenterSlot,
  topRightExtra,
  children,
}: PortalShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { pushToast } = useToast();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const currentNav =
    [...navItems]
      .sort((a, b) => b.href.length - a.href.length)
      .find(
        (item) =>
          pathname === item.href ||
          (item.href !== breadcrumbRootHref && pathname.startsWith(`${item.href}/`))
      ) ?? navItems[0];

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [mobileOpen]);

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    setProfileOpen(false);
    pushToast({ title: logoutToastTitle, tone: "info" });
    router.push("/auth/login");
  };

  return (
    <div className="flex min-h-screen bg-soft-bg text-ink-primary">
      {/* Desktop Collapsible Deep Forest-Teal Sidebar */}
      <aside
        aria-label={`${breadcrumbRootLabel} Navigation`}
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col justify-between border-r border-clinical-teal bg-forest-teal text-white transition-all duration-300 lg:flex",
          collapsed ? "w-20" : "w-64"
        )}
      >
        <div className="flex flex-col overflow-y-auto p-3">
          <div className="mb-4 flex items-center justify-between gap-2 px-1.5 pt-1">
            <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-clinical-teal">
                <Image src={pulseMark} alt="PulseCamp Health" width={22} height={22} />
              </span>
              {!collapsed ? (
                <div className="flex flex-col">
                  <span className="truncate font-display text-sm font-bold text-white">
                    PulseCamp
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-brand-mint">
                    {roleLabel}
                  </span>
                </div>
              ) : null}
            </Link>

            <button
              type="button"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed((c) => !c)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-teal-100/80 transition hover:bg-clinical-teal hover:text-white"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          </div>

          <ul className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = item.href === currentNav?.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-[40px] items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-all sm:text-sm",
                      active
                        ? "border border-brand-mint/30 bg-clinical-teal text-brand-mint shadow-teal-sm"
                        : "border border-transparent text-teal-100/80 hover:bg-clinical-teal/60 hover:text-white"
                    )}
                  >
                    <span className="flex items-center gap-3 overflow-hidden">
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    </span>
                    {!collapsed && item.href === notificationsHref && unreadCount > 0 ? (
                      <span className="rounded-full bg-brand-mint px-1.5 py-0.5 font-mono text-[10px] font-bold text-forest-teal">
                        {unreadCount}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="border-t border-white/15 p-3">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="flex min-h-[40px] w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium text-teal-100/85 transition hover:bg-red-500/20 hover:text-white"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed ? <span>Sign Out</span> : null}
          </button>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean White Topbar */}
        <header className="sticky top-0 z-30 border-b border-clinical-border bg-white/95 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <IconButton
                aria-label={`Open ${breadcrumbRootLabel.toLowerCase()} menu`}
                variant="outline"
                size="sm"
                className="lg:hidden"
                icon={<Menu className="h-4 w-4" />}
                onClick={() => setMobileOpen(true)}
              />
              <div>
                <Breadcrumbs
                  items={[
                    { label: breadcrumbRootLabel, href: breadcrumbRootHref },
                    { label: currentNav?.label ?? "Overview" },
                  ]}
                />
                <p className="font-display text-base font-bold text-forest-teal sm:text-lg">
                  {currentNav?.label ?? "Overview"}
                </p>
              </div>
            </div>

            {topCenterSlot}

            <div className="order-2 flex items-center gap-2 md:order-3">
              {topRightExtra}

              <Link
                href={notificationsHref}
                aria-label="Notifications center"
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-clinical-border bg-white text-ink-secondary transition hover:border-brand-turquoise hover:bg-mint-surface hover:text-forest-teal"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand-turquoise px-1 font-mono text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                ) : null}
              </Link>

              {/* Profile Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  className="flex h-9 items-center gap-2 rounded-xl border border-clinical-border bg-white px-2.5 text-xs font-medium text-forest-teal transition hover:border-brand-turquoise hover:bg-mint-surface/60"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-forest-teal text-[11px] font-bold text-brand-mint">
                    {user?.full_name?.slice(0, 1).toUpperCase() ?? defaultAvatarLetter}
                  </span>
                  <span className="hidden max-w-[110px] truncate sm:inline">
                    {user?.full_name ?? defaultDisplayName}
                  </span>
                </button>
                {profileOpen ? (
                  <div className="absolute right-0 top-11 z-40 w-56 rounded-xl border border-clinical-border bg-white p-3 text-xs shadow-teal-md">
                    <p className="font-semibold text-forest-teal">{user?.full_name}</p>
                    <p className="truncate font-mono text-[11px] text-ink-muted">
                      {user?.email}
                    </p>
                    <div className="mt-2 border-t border-clinical-border pt-2">
                      {profileLinks.map((link) => (
                        <Link
                          key={link.href}
                          href={link.href}
                          onClick={() => setProfileOpen(false)}
                          className="block rounded-lg px-2 py-1.5 text-ink-secondary hover:bg-mint-surface hover:text-forest-teal"
                        >
                          {link.label}
                        </Link>
                      ))}
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="mt-1 block w-full rounded-lg px-2 py-1.5 text-left font-medium text-red-600 hover:bg-red-50"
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
          {user?.is_demo ? (
            <div className="mb-5">
              <Alert
                variant="info"
                title="Read-Only Demo Mode Active"
                description="You are exploring PulseCamp Health with an isolated demonstration account. Production records are hidden and changes cannot be saved."
              />
            </div>
          ) : null}
          {children}
        </main>
      </div>

      {/* Mobile Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen ? (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-forest-teal/55 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.22 }}
              className="relative z-10 flex h-full w-72 flex-col justify-between border-r border-clinical-teal bg-forest-teal p-4 text-white shadow-teal-lg"
            >
              <div className="overflow-y-auto">
                <div className="mb-5 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-clinical-teal">
                      <Image src={pulseMark} alt="" width={20} height={20} />
                    </span>
                    <span className="font-display text-sm font-bold text-white">
                      {roleLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Close navigation menu"
                    onClick={() => setMobileOpen(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-teal-100 hover:bg-clinical-teal hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <ul className="space-y-1">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const active = item.href === currentNav?.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => setMobileOpen(false)}
                          className={cn(
                            "flex min-h-[42px] items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm font-medium transition",
                            active
                              ? "border border-brand-mint/30 bg-clinical-teal text-brand-mint"
                              : "text-teal-100/80 hover:bg-clinical-teal/60 hover:text-white"
                          )}
                        >
                          <span className="flex items-center gap-3">
                            <Icon className="h-4 w-4" />
                            <span>{item.label}</span>
                          </span>
                          {item.href === notificationsHref && unreadCount > 0 ? (
                            <span className="rounded-full bg-brand-mint px-1.5 py-0.5 font-mono text-[10px] font-bold text-forest-teal">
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
                className="flex min-h-[42px] items-center gap-3 rounded-xl border border-white/15 bg-white/10 px-3 text-sm font-medium text-white hover:bg-red-500/25"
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
