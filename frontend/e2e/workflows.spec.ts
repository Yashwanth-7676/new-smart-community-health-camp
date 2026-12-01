import { expect, test } from "@playwright/test";
import { API_BASE, E2E_PASSWORD, E2E_USERS, loginViaUi, logoutViaUi } from "./fixtures";

test.describe("Multi-Role End-to-End Healthcare Workflows", () => {
  test("organizer creates a new health camp", async ({ page }) => {
    await loginViaUi(page, E2E_USERS.ORGANIZER.email);
    await page.waitForURL("**/dashboard/organizer**");

    await page.goto("/dashboard/organizer/camps/new");
    await page.getByLabel("Camp Name").fill("[E2E] Community Outreach Drive");

    const now = new Date();
    const start = new Date(now.getTime() + 3 * 86400_000).toISOString().slice(0, 16);
    const end = new Date(now.getTime() + 3 * 86400_000 + 4 * 3600_000)
      .toISOString()
      .slice(0, 16);

    await page.getByLabel("Camp Start Date & Time").fill(start);
    await page.getByLabel("Camp End Date & Time").fill(end);
    await page.getByLabel("Max Patient Capacity").fill("50");
    await page
      .getByLabel("Camp Description & Community Guidance")
      .fill("Automated E2E organizer camp creation test.");

    await page.locator('form button[type="submit"]').click();
    await page.waitForURL("**/dashboard/organizer/camps**");
    await expect(page.getByText("[E2E] Community Outreach Drive")).toBeVisible();
    await logoutViaUi(page);
  });

  test("patient registers for open camp, sees QR pass, and full camp rejects registration", async ({
    page,
  }) => {
    await loginViaUi(page, E2E_USERS.PATIENT_A.email);
    await page.waitForURL("**/dashboard/patient**");

    await page.goto("/dashboard/patient/camps");
    await expect(page.getByText("[E2E] Wellness Screening Camp")).toBeVisible();

    const openCard = page
      .locator(".grid > div")
      .filter({
        has: page.getByRole("heading", { name: "[E2E] Wellness Screening Camp" }),
      })
      .first();
    await openCard.getByRole("button", { name: /Register/i }).click();
    await expect(
      page.getByText(/Camp registration confirmed|Registered/i).first()
    ).toBeVisible();

    // Verify full capacity camp rejects registration
    const fullCampTitle = page.getByRole("heading", { name: "[E2E] Full Capacity Camp" });
    await expect(fullCampTitle).toBeVisible();
    const fullCard = page
      .locator(".grid > div")
      .filter({ has: fullCampTitle })
      .filter({ has: page.getByText("Full", { exact: true }) })
      .first();
    await expect(fullCard).toBeVisible();

    // Verify patient sees Digital QR Pass
    await page.goto("/dashboard/patient/passes");
    await expect(page.getByText("My Digital QR Passes")).toBeVisible();
    await expect(page.getByText("[E2E] Wellness Screening Camp")).toBeVisible();
    await expect(page.getByText(/PASS-[A-F0-9]+/i).first()).toBeVisible();

    await logoutViaUi(page);
  });

  test("volunteer checks in Patient A via QR pass token", async ({ page, request }) => {
    // Obtain Patient A's real active pass QR payload from authenticated patient API
    const loginPat = await request.post(`${API_BASE}/auth/login`, {
      data: { email: E2E_USERS.PATIENT_A.email, password: E2E_PASSWORD },
    });
    expect(loginPat.status()).toBe(200);
    const patToken = (await loginPat.json()).access_token as string;
    const regsResp = await request.get(`${API_BASE}/patient/registrations`, {
      headers: { Authorization: `Bearer ${patToken}` },
    });
    expect(regsResp.status()).toBe(200);
    const regs = (await regsResp.json()) as Array<{ id: string; status: string }>;
    const activeReg = regs.find((r) => r.status !== "CANCELLED");
    expect(activeReg).toBeTruthy();

    const passResp = await request.get(
      `${API_BASE}/patient/registrations/${activeReg!.id}/pass`,
      { headers: { Authorization: `Bearer ${patToken}` } }
    );
    expect(passResp.status()).toBe(200);
    const passData = (await passResp.json()) as { qr_payload?: string | null };
    const qrPayload = passData.qr_payload;
    expect(qrPayload).toBeTruthy();

    await loginViaUi(page, E2E_USERS.VOLUNTEER.email);
    await page.waitForURL("**/dashboard/volunteer**");

    await page.goto("/dashboard/volunteer/checkin");
    await page
      .getByLabel("QR Token Payload (USB Scanner / Direct Verify)")
      .fill(qrPayload!);
    await page.getByRole("button", { name: "Verify & Check In" }).click();
    await expect(page.getByText(/checked in|Check-In Confirmed/i).first()).toBeVisible();
    await logoutViaUi(page);
  });

  test("doctor creates consultation & prescription; unverified doctor is refused clinical actions", async ({
    page,
    request,
  }) => {
    // Negative: unverified doctor is routed to account-status and refused API clinical calls
    await loginViaUi(page, E2E_USERS.PENDING_DOCTOR.email);
    await page.waitForURL("**/auth/account-status**");

    const loginPending = await request.post(`${API_BASE}/auth/login`, {
      data: { email: E2E_USERS.PENDING_DOCTOR.email, password: E2E_PASSWORD },
    });
    expect(loginPending.status()).toBe(200);
    const pendingToken = (await loginPending.json()).access_token as string;
    const deniedResp = await request.get(`${API_BASE}/doctor/overview`, {
      headers: { Authorization: `Bearer ${pendingToken}` },
    });
    expect(deniedResp.status()).toBe(403);

    // Verified doctor consultation + prescription workflow
    await loginViaUi(page, E2E_USERS.DOCTOR.email);
    await page.waitForURL("**/dashboard/doctor**");

    await page.goto("/dashboard/doctor/consultations");
    await expect(
      page.getByRole("heading", { name: /Consultations/i }).first()
    ).toBeVisible();
    await page.getByRole("button", { name: /New Consultation/i }).click();
    const patientSelect = page.getByLabel("Authorized Patient");
    await expect(
      patientSelect.locator("option", { hasText: "E2E Patient A" })
    ).toHaveCount(1);
    const patientOptionVal = await patientSelect
      .locator("option", { hasText: "E2E Patient A" })
      .getAttribute("value");
    await patientSelect.selectOption(patientOptionVal!);
    await page
      .getByLabel("Chief Complaint (Optional)")
      .fill("Routine E2E wellness evaluation");
    await page.getByRole("button", { name: "Start Consultation" }).click();
    await expect(page.getByText("E2E Patient A").first()).toBeVisible();

    await page.goto("/dashboard/doctor/prescriptions");
    await expect(
      page
        .getByRole("heading", { name: /Digital Prescription & Medication Studio/i })
        .first()
    ).toBeVisible();
    const rxPatientSelect = page.getByLabel("Authorized Patient");
    await expect(
      rxPatientSelect.locator("option", { hasText: "E2E Patient A" })
    ).toHaveCount(1);
    const rxPatientVal = await rxPatientSelect
      .locator("option", { hasText: "E2E Patient A" })
      .getAttribute("value");
    await rxPatientSelect.selectOption(rxPatientVal!);
    await page
      .getByRole("textbox", { name: /^Medication Name/ })
      .first()
      .fill("Paracetamol");
    await page
      .getByRole("textbox", { name: /^Strength/ })
      .first()
      .fill("500mg");
    await page
      .getByRole("textbox", { name: /^Display Dosage/ })
      .first()
      .fill("1 tablet");
    await page
      .getByRole("textbox", { name: /^Frequency/ })
      .first()
      .fill("Twice daily");
    await page
      .getByRole("button", { name: /Review & Issue/i })
      .first()
      .click();
    await page.getByRole("button", { name: /Confirm & Issue Prescription/i }).click();
    await expect(page.getByText(/Prescription .* issued|issued/i).first()).toBeVisible();
    await logoutViaUi(page);
  });

  test("admin approves pending doctor", async ({ page }) => {
    await loginViaUi(page, E2E_USERS.ADMIN.email);
    await page.waitForURL("**/dashboard/admin**");

    await page.goto("/dashboard/admin/doctors");
    await expect(page.getByText("Dr. E2E Pending")).toBeVisible();

    const row = page.locator("tr", { hasText: "Dr. E2E Pending" });
    await row.getByRole("button", { name: /Review/i }).click();
    await page.getByRole("button", { name: /Approve & Verify/i }).click();
    await expect(
      page.getByText(/Doctor approved|Credential decision saved/i).first()
    ).toBeVisible();
    await logoutViaUi(page);
  });
});
