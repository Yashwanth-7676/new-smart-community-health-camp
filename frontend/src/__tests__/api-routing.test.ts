import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";

describe("Same-origin API and cookie routing configuration", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it("uses NEXT_PUBLIC_API_URL=/api and sends credentials + X-CSRF-Token on relative /api requests", async () => {
    process.env.NEXT_PUBLIC_API_URL = "/api";
    vi.resetModules();

    const { APP_META } = await import("@/constants/theme");
    const { apiRequest } = await import("@/services/api-client");

    expect(APP_META.apiBaseUrl).toBe("/api");

    Object.defineProperty(document, "cookie", {
      writable: true,
      value: "schcms_csrf=csrf-test-token-123",
    });

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ access_token: "tok" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await apiRequest("/auth/refresh", {
      method: "POST",
      skipAuth: true,
      includeCsrf: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe("/api/auth/refresh");
    expect(init.credentials).toBe("include");
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe(
      "csrf-test-token-123"
    );
  });

  it("configures /api/:path* rewrite only when BACKEND_API_ORIGIN is set server-side", async () => {
    delete process.env.BACKEND_API_ORIGIN;
    vi.resetModules();
    const { default: configWithoutOrigin } = await import("../../next.config");
    expect(await configWithoutOrigin.rewrites?.()).toEqual([]);

    process.env.BACKEND_API_ORIGIN = "https://pulsecamp-api.example.com/";
    vi.resetModules();
    const { default: configWithOrigin } = await import("../../next.config");
    expect(await configWithOrigin.rewrites?.()).toEqual([
      {
        source: "/api/:path*",
        destination: "https://pulsecamp-api.example.com/api/:path*",
      },
    ]);
    expect(nextConfig).toBeDefined();
  });
});
