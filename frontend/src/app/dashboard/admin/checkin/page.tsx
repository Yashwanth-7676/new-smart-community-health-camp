"use client";

import { Suspense } from "react";
import { CampCheckinWorkspace } from "@/components/checkin/CampCheckinWorkspace";
import { Spinner } from "@/components/feedback/Spinner";

export default function AdminCheckinPage() {
  return (
    <Suspense fallback={<Spinner size="lg" />}>
      <CampCheckinWorkspace roleScope="ADMIN" />
    </Suspense>
  );
}
