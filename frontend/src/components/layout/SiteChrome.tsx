"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";

export function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isPortalShell =
    pathname.startsWith("/dashboard/admin") ||
    pathname.startsWith("/dashboard/patient") ||
    pathname.startsWith("/dashboard/doctor") ||
    pathname.startsWith("/dashboard/organizer") ||
    pathname.startsWith("/dashboard/volunteer");

  if (isPortalShell) {
    return <div className="flex min-h-screen flex-col">{children}</div>;
  }

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-xl focus:border focus:border-neon-cyan focus:bg-midnight focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-neon-cyan focus:shadow-cyan-glow"
      >
        Skip to main content
      </a>
      <Navbar />
      <div id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </div>
      <Footer />
    </>
  );
}
