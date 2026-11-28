import { apiRequest, ApiClientError } from "@/services/api-client";
import type { ApiHealthResponse, DatabaseHealthResponse } from "@/types/health";

export async function fetchApiHealth(): Promise<ApiHealthResponse> {
  return apiRequest<ApiHealthResponse>("/health", { cache: "no-store" });
}

export async function fetchDatabaseHealth(): Promise<DatabaseHealthResponse> {
  try {
    return await apiRequest<DatabaseHealthResponse>("/health/database", {
      cache: "no-store",
    });
  } catch (error) {
    if (
      error instanceof ApiClientError &&
      error.status === 503 &&
      typeof error.payload === "object" &&
      error.payload !== null
    ) {
      return error.payload as DatabaseHealthResponse;
    }
    throw error;
  }
}
