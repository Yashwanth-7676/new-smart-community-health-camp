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
      <Navbar />
      <div className="flex-1">{children}</div>
      <Footer />
    </>
  );
}
