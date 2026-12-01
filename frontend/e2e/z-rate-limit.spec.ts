/**
 * Rate-limit test – runs last (z- prefix) to let any shared per-IP window expire.
 *
 * Isolation notes:
 *   – Uses a dedicated account (ratelimit@e2e.pulsecamp.dev) that no other spec touches.
 *   – The backend rate-limiter keys on BOTH the account email AND the client IP.
 *     In E2E mode the IP is 127.0.0.1 (localhost), which is shared across all tests.
 *     This test runs last (file name starts with "z-") so the per-IP window from
 *     preceding failed-login attempts has had the most time to age out.
 *   – If the backend ever adds per-account-only keying this test becomes fully
 *     independent of test order; until then the z- ordering is the safety net.
 *   – A dedicated 60-second timeout is set so the browser does not abandon the test
 *     mid-loop if the backend is slow under CI load.
 */
import { expect, test } from "@playwright/test";
import { E2E_USERS } from "./fixtures";

test.describe("Authentication Rate Limiting (Executed Last)", () => {
  test.setTimeout(90_000);

  test("triggers login rate limiting after repeated wrong passwords", async ({
    page,
  }) => {
    // Use fresh page state – do not inherit cookies from earlier tests.
    await page.context().clearCookies();

    await page.goto("/auth/login");
    let sawRateLimit = false;
    for (let attempt = 0; attempt < 7; attempt++) {
      await page.getByLabel("Email Address").fill(E2E_USERS.RATE_LIMIT.email);
      await page.getByRole("textbox", { name: /^Password/ }).fill("WrongPassword#999");
      const [resp] = await Promise.all([
        page.waitForResponse((r) => r.url().includes("/api/auth/login")),
        page.getByRole("button", { name: "Sign In" }).click(),
      ]);
      if (resp.status() === 429) {
        sawRateLimit = true;
        break;
      }
    }
    expect(sawRateLimit).toBe(true);
    await expect(
      page.getByText(/Too many authentication attempts|temporarily locked/i)
    ).toBeVisible();
  });
});
