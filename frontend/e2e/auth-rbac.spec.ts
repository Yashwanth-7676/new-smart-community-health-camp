import { expect, test } from "@playwright/test";
import { API_BASE, E2E_PASSWORD, E2E_USERS, loginViaUi, logoutViaUi } from "./fixtures";

test.describe("Authentication, RBAC & Negative Security Controls", () => {
  for (const [roleName, account] of [
    ["ADMIN", E2E_USERS.ADMIN],
    ["ORGANIZER", E2E_USERS.ORGANIZER],
    ["DOCTOR", E2E_USERS.DOCTOR],
    ["VOLUNTEER", E2E_USERS.VOLUNTEER],
    ["PATIENT", E2E_USERS.PATIENT_A],
  ] as const) {
    test(`logs in and logs out cleanly as ${roleName}`, async ({ page }) => {
      await loginViaUi(page, account.email);
      await page.waitForURL(`**${account.dashboardPath}**`);
      await expect(page).toHaveURL(new RegExp(`${account.dashboardPath}$`));
      await logoutViaUi(page);
    });
  }

  test("blocks a patient from visiting admin and doctor routes", async ({ page }) => {
    await loginViaUi(page, E2E_USERS.PATIENT_A.email);
    await page.waitForURL("**/dashboard/patient**");

    await page.goto("/dashboard/admin");
    await page.waitForURL(/\/(unauthorized|dashboard\/patient)/);
    await expect(page).not.toHaveURL(/\/dashboard\/admin$/);

    await page.goto("/dashboard/doctor");
    await page.waitForURL(/\/(unauthorized|dashboard\/patient)/);
    await expect(page).not.toHaveURL(/\/dashboard\/doctor$/);
  });

  test("prevents Patient A from reading Patient B's medical records via API", async ({
    request,
  }) => {
    const loginA = await request.post(`${API_BASE}/auth/login`, {
      data: { email: E2E_USERS.PATIENT_A.email, password: E2E_PASSWORD },
    });
    expect(loginA.status()).toBe(200);
    const tokenA = (await loginA.json()).access_token as string;

    const loginB = await request.post(`${API_BASE}/auth/login`, {
      data: { email: E2E_USERS.PATIENT_B.email, password: E2E_PASSWORD },
    });
    expect(loginB.status()).toBe(200);
    const tokenB = (await loginB.json()).access_token as string;

    // Fetch Patient B's own medical record ID
    const recordsB = await request.get(`${API_BASE}/patient/medical-records`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(recordsB.status()).toBe(200);
    const itemsB = (await recordsB.json()) as Array<{ id: string }>;
    expect(itemsB.length).toBeGreaterThan(0);
    const recordIdB = itemsB[0].id;

    // Patient A attempts IDOR read on Patient B's record
    const idorResp = await request.get(
      `${API_BASE}/patient/medical-records/${recordIdB}`,
      {
        headers: { Authorization: `Bearer ${tokenA}` },
      }
    );
    expect([403, 404]).toContain(idorResp.status());
  });
});
