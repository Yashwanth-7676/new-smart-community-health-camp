"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Building2,
  CalendarClock,
  HeartHandshake,
  Layers,
  LayoutDashboard,
  Plus,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Stethoscope,
  Tent,
  Users,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { PortalShell } from "@/components/layout/PortalShell";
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
  const [quickOpen, setQuickOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<GlobalSearchResponse | null>(null);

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

  const topCenterSlot = (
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
        className="h-9 w-full rounded-xl border border-clinical-border bg-soft-bg pl-9 pr-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-brand-turquoise focus:bg-white focus:outline-none"
      />
      {searchResults && searchQuery.trim().length >= 2 ? (
        <div className="absolute left-0 right-0 top-11 z-40 rounded-xl border border-clinical-border bg-white p-2 shadow-teal-md">
          {searchResults.hits.length === 0 ? (
            <p className="px-3 py-2 text-xs text-ink-muted">No matching records found.</p>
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
                    className="flex items-center justify-between rounded-lg px-3 py-2 text-xs transition hover:bg-mint-surface"
                  >
                    <div>
                      <p className="font-semibold text-forest-teal">{hit.title}</p>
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
  );

  const topRightExtra = (
    <>
      <span className="hidden font-mono text-[11px] text-ink-muted xl:inline">
        {todayLabel}
      </span>

      <div className="relative">
        <button
          type="button"
          onClick={() => setQuickOpen((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-brand-turquoise/35 bg-mint-surface px-3 text-xs font-semibold text-forest-teal transition hover:border-brand-turquoise hover:bg-[#ddf0ec]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Quick Actions</span>
        </button>
        {quickOpen ? (
          <div className="absolute right-0 top-11 z-40 w-52 rounded-xl border border-clinical-border bg-white p-2 text-xs shadow-teal-md">
            <Link
              href="/dashboard/admin/camps?create=1"
              onClick={() => setQuickOpen(false)}
              className="block rounded-lg px-3 py-2 text-ink-primary hover:bg-mint-surface hover:text-forest-teal"
            >
              + Create Health Camp
            </Link>
            <Link
              href="/dashboard/admin/medical-operations"
              onClick={() => setQuickOpen(false)}
              className="block rounded-lg px-3 py-2 text-ink-primary hover:bg-mint-surface hover:text-forest-teal"
            >
              Review Approval Center
            </Link>
            <Link
              href="/dashboard/admin/analytics"
              onClick={() => setQuickOpen(false)}
              className="block rounded-lg px-3 py-2 text-ink-primary hover:bg-mint-surface hover:text-forest-teal"
            >
              Open Analytics Reports
            </Link>
          </div>
        ) : null}
      </div>
    </>
  );

  return (
    <PortalShell
      roleLabel="Admin Core"
      breadcrumbRootLabel="Admin"
      breadcrumbRootHref="/dashboard/admin"
      navItems={ADMIN_NAV_ITEMS}
      notificationsHref="/dashboard/admin/notifications"
      unreadCount={unreadCount}
      profileLinks={[{ label: "Platform Settings", href: "/dashboard/admin/settings" }]}
      defaultAvatarLetter="A"
      defaultDisplayName="Admin"
      logoutToastTitle="Administrator signed out"
      topCenterSlot={topCenterSlot}
      topRightExtra={topRightExtra}
    >
      {children}
    </PortalShell>
  );
}
