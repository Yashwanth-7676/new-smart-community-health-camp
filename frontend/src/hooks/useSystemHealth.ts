"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchApiHealth, fetchDatabaseHealth } from "@/services/health.service";
import type { ApiHealthResponse, DatabaseHealthResponse } from "@/types/health";

interface SystemHealthState {
  api: ApiHealthResponse | null;
  database: DatabaseHealthResponse | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useSystemHealth(): SystemHealthState {
  const [api, setApi] = useState<ApiHealthResponse | null>(null);
  const [database, setDatabase] = useState<DatabaseHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [apiRes, dbRes] = await Promise.all([
        fetchApiHealth(),
        fetchDatabaseHealth(),
      ]);
      setApi(apiRes);
      setDatabase(dbRes);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to reach backend API service."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { api, database, loading, error, refresh };
}
