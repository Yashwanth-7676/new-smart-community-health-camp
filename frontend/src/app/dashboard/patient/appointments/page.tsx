"use client";

import { Suspense } from "react";
import { Spinner } from "@/components/feedback/Spinner";
import { PatientSchedulingWorkspace } from "@/components/scheduling/PatientSchedulingWorkspace";

export default function PatientAppointmentsPage() {
  return (
    <Suspense fallback={<Spinner size="lg" />}>
      <PatientSchedulingWorkspace />
    </Suspense>
  );
}
