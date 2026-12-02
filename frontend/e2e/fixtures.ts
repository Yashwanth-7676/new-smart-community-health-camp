import { expect, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";

type StoredCookies = Awaited<ReturnType<BrowserContext["storageState"]>>["cookies"];

const cachedRoleCookies = new Map<string, StoredCookies>();
const cachedApiTokens = new Map<string, string>();

export const E2E_PASSWORD = "E2eTestPass#2026!";

export const E2E_USERS = {
  ADMIN: {
    email: "admin@e2e.pulsecamp.dev",
    dashboardPath: "/dashboard/admin",
  },
  ORGANIZER: {
    email: "organizer@e2e.pulsecamp.dev",
    dashboardPath: "/dashboard/organizer",
  },
  DOCTOR: {
    email: "doctor@e2e.pulsecamp.dev",
    dashboardPath: "/dashboard/doctor",
  },
  PENDING_DOCTOR: {
    email: "pending.doctor@e2e.pulsecamp.dev",
    dashboardPath: "/auth/account-status",
  },
  VOLUNTEER: {
    email: "volunteer@e2e.pulsecamp.dev",
    dashboardPath: "/dashboard/volunteer",
  },
  PATIENT_A: {
    email: "patient.a@e2e.pulsecamp.dev",
    dashboardPath: "/dashboard/patient",
  },
  PATIENT_B: {
    email: "patient.b@e2e.pulsecamp.dev",
    dashboardPath: "/dashboard/patient",
  },
  RATE_LIMIT: {
    email: "ratelimit@e2e.pulsecamp.dev",
    dashboardPath: "/dashboard/patient",
  },
} as const;

export const API_BASE = "http://127.0.0.1:8000/api";

export async function loginViaUi(
  page: Page,
  email: string,
  password = E2E_PASSWORD
): Promise<string | null> {
  await page.goto("/auth/login");
  await page.getByLabel("Email Address").fill(email);
  await page.getByRole("textbox", { name: /^Password/ }).fill(password);
  const [loginResp] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes("/api/auth/login") && r.request().method() === "POST"
    ),
    page.getByRole("button", { name: "Sign In" }).click(),
  ]);
  if (loginResp.status() === 200) {
    const body = (await loginResp.json()) as { access_token?: string };
    if (body.access_token) {
      cachedApiTokens.set(email, body.access_token);
      return body.access_token;
    }
  }
  return null;
}

export async function refreshCachedRoleCookies(page: Page, email: string): Promise<void> {
  const state = await page.context().storageState();
  cachedRoleCookies.set(email, state.cookies);
}

export async function loginAsCachedRole(
  page: Page,
  account: { email: string; dashboardPath: string }
): Promise<void> {
  const existingCookies = cachedRoleCookies.get(account.email);
  if (existingCookies) {
    await page.context().addCookies(existingCookies);
    await Promise.all([
      page
        .waitForResponse(
          (r) => r.url().includes("/api/auth/refresh") && r.request().method() === "POST",
          { timeout: 15_000 }
        )
        .catch(() => null),
      page.goto(account.dashboardPath),
    ]);
    const signOutBtn = page.getByRole("button", { name: "Sign Out" }).first();
    const isAuthenticated = await signOutBtn
      .waitFor({ state: "visible", timeout: 10_000 })
      .then(() => true)
      .catch(() => false);
    if (isAuthenticated && !page.url().includes("/auth/login")) {
      await refreshCachedRoleCookies(page, account.email);
      return;
    }
    cachedRoleCookies.delete(account.email);
    await page.context().clearCookies();
  }

  await loginViaUi(page, account.email);
  await page.waitForURL(`**${account.dashboardPath}**`);
  await refreshCachedRoleCookies(page, account.email);
}

export async function getApiToken(
  request: APIRequestContext,
  email: string,
  password = E2E_PASSWORD
): Promise<string> {
  const cached = cachedApiTokens.get(email);
  if (cached) {
    return cached;
  }
  const resp = await request.post(`${API_BASE}/auth/login`, {
    data: { email, password },
  });
  expect(resp.status()).toBe(200);
  const token = ((await resp.json()) as { access_token: string }).access_token;
  cachedApiTokens.set(email, token);
  return token;
}

export async function logoutViaUi(page: Page) {
  const signOutBtn = page.getByRole("button", { name: "Sign Out" }).first();
  await expect(signOutBtn).toBeVisible();
  await signOutBtn.click();
  await page.waitForURL(/\/(auth\/login(\?.*)?|$)/);
}
