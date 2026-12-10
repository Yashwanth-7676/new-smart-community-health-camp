"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, LayoutDashboard, LogOut, Menu, X } from "lucide-react";
import pulseMark from "@/assets/pulse-mark.svg";
import { useAuth } from "@/components/auth/AuthContext";
import { Badge } from "@/components/data-display/Badge";
import { useToast } from "@/components/feedback/Toast";
import { PageContainer } from "@/components/layout/PageContainer";
import { Button, IconButton } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { PRIMARY_NAV_ITEMS } from "@/constants/navigation";
import { APP_META } from "@/constants/theme";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const { pushToast } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeHref, setActiveHref] = useState("/");

  useEffect(() => {
    setActiveHref(pathname);
  }, [pathname]);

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
    pushToast({ title: "Signed out securely", tone: "info" });
    router.push("/auth/login");
  };

  return (
    <header className="sticky top-0 z-40 border-b border-clinical-border bg-white/95 backdrop-blur-md">
      <PageContainer>
        <div className="flex h-16 items-center justify-between gap-4 sm:h-[72px]">
          <Link
            href="/"
            onClick={() => setActiveHref("/")}
            className="flex items-center gap-3 rounded-lg"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-forest-teal shadow-teal-sm">
              <Image
                src={pulseMark}
                alt="PulseCamp Health"
                width={26}
                height={26}
                priority
              />
            </span>
            <div className="flex flex-col">
              <span className="font-display text-base font-bold tracking-tight text-forest-teal sm:text-lg">
                {APP_META.brandName}
              </span>
              <span className="font-mono text-[10px] font-medium uppercase tracking-widest text-brand-turquoise">
                Community Health Platform
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const isActive = activeHref === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setActiveHref(item.href)}
                  className={cn(
                    "relative rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-mint-surface text-forest-teal"
                      : "text-ink-secondary hover:bg-soft-bg hover:text-forest-teal"
                  )}
                >
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5">
            {user ? (
              <div className="hidden items-center gap-2.5 sm:flex">
                <Badge label={user.role} tone="cyan" dot />
                <Link
                  href={user.dashboard_path}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-clinical-border bg-white px-3.5 py-2 text-xs font-semibold text-forest-teal transition hover:border-brand-turquoise hover:bg-mint-surface"
                >
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  <span>Dashboard</span>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<LogOut className="h-3.5 w-3.5" />}
                  onClick={() => void handleLogout()}
                >
                  Logout
                </Button>
              </div>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  className="hidden rounded-xl px-4 py-2 text-sm font-semibold text-forest-teal transition hover:bg-mint-surface sm:inline-flex"
                >
                  Login
                </Link>
                <Link
                  href="/auth/register"
                  className="hidden items-center gap-1.5 rounded-xl bg-forest-teal px-4 py-2.5 text-sm font-semibold text-white shadow-teal-sm transition hover:bg-clinical-teal sm:inline-flex"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}

            <IconButton
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              variant="ghost"
              size="sm"
              className="lg:hidden"
              icon={mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              onClick={() => setMobileOpen((prev) => !prev)}
            />
          </div>
        </div>
      </PageContainer>

      <AnimatePresence>
        {mobileOpen ? (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="border-t border-clinical-border bg-white px-4 pb-5 pt-3 shadow-teal-md lg:hidden"
          >
            <nav aria-label="Mobile navigation" className="mx-auto max-w-7xl">
              <div className="flex flex-col gap-1">
                {PRIMARY_NAV_ITEMS.map((item) => {
                  const isActive = activeHref === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        setActiveHref(item.href);
                        setMobileOpen(false);
                      }}
                      className={cn(
                        "flex min-h-[42px] items-center rounded-xl px-3.5 py-2 text-sm font-medium transition",
                        isActive
                          ? "bg-mint-surface font-semibold text-forest-teal"
                          : "text-ink-secondary hover:bg-soft-bg hover:text-forest-teal"
                      )}
                    >
                      {item.label}
                    </Link>
                  );
                })}
                {user ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-clinical-border pt-3">
                    <Link
                      href={user.dashboard_path}
                      onClick={() => setMobileOpen(false)}
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-clinical-border bg-mint-surface text-sm font-semibold text-forest-teal"
                    >
                      Dashboard
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-red-200 bg-red-50 text-sm font-semibold text-red-700"
                    >
                      Logout
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-clinical-border pt-3">
                    <Link
                      href="/auth/login"
                      onClick={() => setMobileOpen(false)}
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-clinical-border bg-white text-sm font-semibold text-forest-teal"
                    >
                      Login
                    </Link>
                    <Link
                      href="/auth/register"
                      onClick={() => setMobileOpen(false)}
                      className="flex min-h-[42px] items-center justify-center rounded-xl bg-forest-teal text-sm font-semibold text-white"
                    >
                      Get Started
                    </Link>
                  </div>
                )}
              </div>
            </nav>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
