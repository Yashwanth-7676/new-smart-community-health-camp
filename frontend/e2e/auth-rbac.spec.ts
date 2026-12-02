import { expect, test } from "@playwright/test";
import {
  API_BASE,
  E2E_USERS,
  getApiToken,
  loginAsCachedRole,
  loginViaUi,
  logoutViaUi,
  refreshCachedRoleCookies,
} from "./fixtures";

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
    await loginAsCachedRole(page, E2E_USERS.PATIENT_A);

    await page.goto("/dashboard/admin");
    await page.waitForURL(/\/(unauthorized|dashboard\/patient)/);
    await expect(page).not.toHaveURL(/\/dashboard\/admin$/);

    await page.goto("/dashboard/doctor");
    await page.waitForURL(/\/(unauthorized|dashboard\/patient)/);
    await expect(page).not.toHaveURL(/\/dashboard\/doctor$/);
    await refreshCachedRoleCookies(page, E2E_USERS.PATIENT_A.email);
  });

  test("prevents Patient A from reading Patient B's medical records via API", async ({
    request,
  }) => {
    const tokenA = await getApiToken(request, E2E_USERS.PATIENT_A.email);
    const tokenB = await getApiToken(request, E2E_USERS.PATIENT_B.email);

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
