import type { ReactNode } from "react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PatientShell } from "@/components/patient/PatientShell";

export default function PatientLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={["PATIENT"]}>
      <PatientShell>{children}</PatientShell>
    </ProtectedRoute>
  );
}
