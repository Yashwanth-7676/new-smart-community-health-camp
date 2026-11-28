"use client";

import { Suspense } from "react";
import { CampOperationsWorkspace } from "@/components/camp-operations/CampOperationsWorkspace";
import { Spinner } from "@/components/feedback/Spinner";

export default function AdminCampOperationsPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <CampOperationsWorkspace roleScope="ADMIN" />
    </Suspense>
  );
}
