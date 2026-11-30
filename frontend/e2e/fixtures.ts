import { expect, type Page } from "@playwright/test";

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

export async function loginViaUi(page: Page, email: string, password = E2E_PASSWORD) {
  await page.goto("/auth/login");
  await page.getByLabel("Email Address").fill(email);
  await page.getByRole("textbox", { name: /^Password/ }).fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
}

export async function logoutViaUi(page: Page) {
  const signOutBtn = page.getByRole("button", { name: "Sign Out" }).first();
  await expect(signOutBtn).toBeVisible();
  await signOutBtn.click();
  await page.waitForURL(/\/(auth\/login(\?.*)?|$)/);
}
