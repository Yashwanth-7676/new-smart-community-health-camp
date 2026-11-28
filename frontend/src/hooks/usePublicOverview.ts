"use client";

import { useEffect, useState } from "react";
import { DEMO_CAMP_PREVIEWS } from "@/constants/landing";
import { fetchPublicOverview, type PublicOverviewData } from "@/services/public.service";

export function usePublicOverview() {
  const [data, setData] = useState<PublicOverviewData>({
    backendOnline: false,
    hasLiveDatabaseStats: false,
    camps: DEMO_CAMP_PREVIEWS,
    isDemoData: true,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchPublicOverview()
      .then((res) => {
        if (active) setData(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { ...data, loading };
}
