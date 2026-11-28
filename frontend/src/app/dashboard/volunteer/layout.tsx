import type { ReactNode } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { VolunteerShell } from "@/components/volunteer/VolunteerShell";

export default function VolunteerLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={["VOLUNTEER"]}>
      <VolunteerShell>{children}</VolunteerShell>
    </ProtectedRoute>
  );
}
