import { expect, test } from "@playwright/test";
import { E2E_USERS } from "./fixtures";

test.describe("Authentication Rate Limiting (Executed Last)", () => {
  test("triggers login rate limiting after repeated wrong passwords", async ({
    page,
  }) => {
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
