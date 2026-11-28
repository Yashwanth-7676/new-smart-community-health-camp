import type { ReactNode } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { DoctorShell } from "@/components/doctor/DoctorShell";

export default function DoctorLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={["DOCTOR"]}>
      <DoctorShell>{children}</DoctorShell>
    </ProtectedRoute>
  );
}
