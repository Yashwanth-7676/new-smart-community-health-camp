import { APP_META } from "@/constants/theme";

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly payload: unknown;

  constructor(message: string, status: number, payload?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.payload = payload;
  }
}

let inMemoryAccessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function readBrowserCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function extractApiErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again."
): string {
  if (
    error instanceof ApiClientError &&
    error.payload &&
    typeof error.payload === "object"
  ) {
    const data = error.payload as { detail?: unknown };
    if (typeof data.detail === "string") return data.detail;
    if (Array.isArray(data.detail) && data.detail.length > 0) {
      const first = data.detail[0] as { msg?: string };
      if (first?.msg) return first.msg;
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

interface RequestOptions extends RequestInit {
  timeoutMs?: number;
  skipAuth?: boolean;
  includeCsrf?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    timeoutMs = 10000,
    headers,
    skipAuth = false,
    includeCsrf = false,
    ...init
  } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${APP_META.apiBaseUrl}${normalizedPath}`;

  const mergedHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    ...(headers as Record<string, string> | undefined),
  };

  if (!skipAuth && inMemoryAccessToken) {
    mergedHeaders.Authorization = `Bearer ${inMemoryAccessToken}`;
  }

  if (includeCsrf) {
    const csrf = readBrowserCookie("schcms_csrf");
    if (csrf) {
      mergedHeaders["X-CSRF-Token"] = csrf;
    }
  }

  try {
    const response = await fetch(url, {
      ...init,
      credentials: "include",
      signal: controller.signal,
      headers: mergedHeaders,
    });

    const contentType = response.headers.get("content-type") ?? "";
    const payload = contentType.includes("application/json")
      ? await response.json()
      : await response.text();

    if (!response.ok) {
      throw new ApiClientError(
        `API request failed with status ${response.status}`,
        response.status,
        payload
      );
    }

    return payload as T;
  } finally {
    clearTimeout(timer);
  }
}
