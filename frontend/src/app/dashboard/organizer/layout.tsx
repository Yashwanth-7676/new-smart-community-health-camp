import type { ReactNode } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { OrganizerShell } from "@/components/organizer/OrganizerShell";

export default function OrganizerLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={["ORGANIZER"]}>
      <OrganizerShell>{children}</OrganizerShell>
    </ProtectedRoute>
  );
}
