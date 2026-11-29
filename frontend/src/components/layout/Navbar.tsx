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
    <header className="sticky top-0 z-40 px-3 pt-3 sm:px-6">
      <PageContainer className="glass-nav rounded-2xl border border-white/10 shadow-glass">
        <div className="flex h-16 items-center justify-between gap-4">
          <Link
            href="/"
            onClick={() => setActiveHref("/")}
            className="flex items-center gap-3 rounded-lg"
          >
            <Image
              src={pulseMark}
              alt="PulseCamp Health"
              width={34}
              height={34}
              priority
            />
            <div className="flex flex-col">
              <span className="font-display text-sm font-bold tracking-tight text-ink-primary sm:text-base">
                {APP_META.brandName}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-widest text-neon-cyan/80">
                Community Health Grid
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
                    "relative rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                    isActive
                      ? "text-neon-cyan"
                      : "text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                  )}
                >
                  {isActive ? (
                    <motion.span
                      layoutId="navbar-active-pill"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                      className="absolute inset-0 -z-10 rounded-lg border border-neon-cyan/25 bg-neon-cyan/10"
                    />
                  ) : null}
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
                  className="glass-control inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-ink-primary transition hover:border-neon-cyan/50 hover:text-neon-cyan"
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
                  className="hidden rounded-xl px-3.5 py-2 text-sm font-medium text-ink-secondary transition hover:bg-white/5 hover:text-ink-primary sm:inline-flex"
                >
                  Login
                </Link>
                <Link
                  href="/auth/register"
                  className="hidden items-center gap-1.5 rounded-xl border border-neon-cyan/45 bg-gradient-to-r from-electric-blue via-accent-violet to-neon-cyan px-4 py-2 text-sm font-semibold text-ink-primary shadow-glow-button transition hover:brightness-110 sm:inline-flex"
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
            className="mx-auto mt-2 max-w-7xl lg:hidden"
          >
            <nav aria-label="Mobile navigation" className="glass-modal rounded-2xl p-4">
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
                          ? "border border-neon-cyan/30 bg-neon-cyan/10 text-neon-cyan"
                          : "text-ink-secondary hover:bg-white/5 hover:text-ink-primary"
                      )}
                    >
                      {item.label}
                    </Link>
                  );
                })}
                {user ? (
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
                    <Link
                      href={user.dashboard_path}
                      onClick={() => setMobileOpen(false)}
                      className="glass-control flex min-h-[42px] items-center justify-center rounded-xl text-sm font-medium text-neon-cyan"
                    >
                      Dashboard
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-critical-crimson/40 bg-critical-crimson/15 text-sm font-semibold text-rose-200"
                    >
                      Logout
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
                    <Link
                      href="/auth/login"
                      onClick={() => setMobileOpen(false)}
                      className="glass-control flex min-h-[42px] items-center justify-center rounded-xl text-sm font-medium text-ink-primary"
                    >
                      Login
                    </Link>
                    <Link
                      href="/auth/register"
                      onClick={() => setMobileOpen(false)}
                      className="flex min-h-[42px] items-center justify-center rounded-xl border border-neon-cyan/40 bg-electric-blue text-sm font-semibold text-white"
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
