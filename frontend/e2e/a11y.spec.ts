import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { E2E_USERS, loginViaUi, logoutViaUi } from "./fixtures";

async function expectNoAxeViolations(
  page: import("@playwright/test").Page,
  routeName: string
) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze();
  expect(
    results.violations,
    `Accessibility violations on ${routeName}:\n${JSON.stringify(results.violations, null, 2)}`
  ).toEqual([]);
}

test.describe("Axe-Core Accessibility Checks (WCAG 2.1 A/AA)", () => {
  test("public landing, login, and register pages have zero axe-core violations", async ({
    page,
  }) => {
    for (const route of ["/", "/auth/login", "/auth/register"]) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await expectNoAxeViolations(page, route);
    }
  });

  for (const [role, account] of [
    ["ADMIN", E2E_USERS.ADMIN],
    ["DOCTOR", E2E_USERS.DOCTOR],
    ["ORGANIZER", E2E_USERS.ORGANIZER],
    ["VOLUNTEER", E2E_USERS.VOLUNTEER],
    ["PATIENT", E2E_USERS.PATIENT_A],
  ] as const) {
    test(`${role} dashboard has zero axe-core violations`, async ({ page }) => {
      await loginViaUi(page, account.email);
      await page.waitForURL(`**${account.dashboardPath}**`);
      await page.waitForLoadState("networkidle");
      await expectNoAxeViolations(page, account.dashboardPath);
      await logoutViaUi(page);
    });
  }
});
