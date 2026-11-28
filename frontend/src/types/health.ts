export interface ApiHealthResponse {
  status: "ok";
  service: string;
  version: string;
  environment: string;
  timestamp: string;
}

export interface DatabaseHealthResponse {
  status: "ok" | "unhealthy";
  connected: boolean;
  dialect: string;
  target: string;
  latency_ms: number | null;
  detail: string;
  timestamp: string;
}
