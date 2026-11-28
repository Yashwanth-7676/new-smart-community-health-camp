import { apiRequest } from "@/services/api-client";
import { DEMO_CAMP_PREVIEWS, type HealthCampPreview } from "@/constants/landing";
import type { ApiHealthResponse } from "@/types/health";

export interface PublicOverviewData {
  backendOnline: boolean;
  hasLiveDatabaseStats: boolean;
  camps: HealthCampPreview[];
  isDemoData: boolean;
}

/**
 * Fetches live public health/overview telemetry when backend endpoints are online.
 * Falls back cleanly to clearly labeled demonstration previews without inventing metrics.
 */
export async function fetchPublicOverview(): Promise<PublicOverviewData> {
  let backendOnline = false;
  try {
    const health = await apiRequest<ApiHealthResponse>("/health", {
      cache: "no-store",
      timeoutMs: 3000,
    });
    backendOnline = health.status === "ok";
  } catch {
    backendOnline = false;
  }

  return {
    backendOnline,
    hasLiveDatabaseStats: false,
    camps: DEMO_CAMP_PREVIEWS,
    isDemoData: true,
  };
}
