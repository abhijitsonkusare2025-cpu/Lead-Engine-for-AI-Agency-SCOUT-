import { test, expect, type Page, type APIRequestContext } from "@playwright/test";

// Journeys from docs/e2e-test.md. Runs against `npm run dev:mock` (SCOUT_MOCK_APIS=true).
// Login comes from the environment; never hard-code credentials here.

const EMAIL = process.env.E2E_USER_EMAIL ?? "";
const PASSWORD = process.env.E2E_USER_PASSWORD ?? "";
const CRON_SECRET = process.env.CRON_SECRET ?? "";
const MISSION_NAME = `E2E Dental Dubai ${Date.now()}`;

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  if (!EMAIL || !PASSWORD || !CRON_SECRET) {
    throw new Error("Set E2E_USER_EMAIL, E2E_USER_PASSWORD and CRON_SECRET in .env.local");
  }
});

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/missions/);
}

async function tickUntilDone(page: Page, request: APIRequestContext) {
  for (let i = 0; i < 20; i++) {
    const res = await request.post("/api/cron/tick", {
      headers: { Authorization: `Bearer ${CRON_SECRET}` },
    });
    expect(res.ok()).toBeTruthy();
    await page.reload();
    const status = (await page.getByTestId("run-status").textContent())?.trim();
    if (status === "Done" || status === "Budget used") return status;
  }
  throw new Error("Run did not finish after 20 ticks");
}

test("J1-J6: mission run produces scored leads with proof links", async ({ page, request }) => {
  // J1 sign in
  await signIn(page);
  await expect(page.getByTestId("nav-user")).toContainText(EMAIL);

  // J2 create mission
  await page.getByTestId("mission-new").click();
  await page.getByTestId("mission-form-name").fill(MISSION_NAME);
  await page.getByTestId("mission-form-offer").fill("WhatsApp booking assistant for clinics");
  await page.getByTestId("mission-form-industry").fill("Dental clinics");
  await page.getByTestId("mission-form-country").selectOption("AE");
  await page.getByTestId("mission-form-city").fill("Dubai");
  await page.getByTestId("mission-form-save").click();
  const row = page.getByTestId("mission-row").filter({ hasText: MISSION_NAME });
  await expect(row).toBeVisible();

  // J3 run mission
  await row.click();
  await page.getByTestId("mission-run").click();
  const final = await tickUntilDone(page, request);
  expect(final).toBe("Done");
  for (const agent of ["prospect", "enrich", "assess"]) {
    await expect(page.getByTestId(`agent-progress-${agent}`)).toContainText("3 / 3");
  }

  // J4 leads and tiers
  const missionUrl = new URL(page.url());
  const missionId = missionUrl.pathname.split("/").pop();
  await page.goto(`/leads?mission=${missionId}`);
  await expect(page.getByTestId("lead-row")).toHaveCount(3);
  const smile = page.getByTestId("lead-row").filter({ hasText: "Smile Dental Test" });
  await expect(smile.getByTestId("lead-tier")).toHaveText("A");

  // J5 every point has proof
  await smile.click();
  const parts = await Promise.all(
    ["score-fit", "score-need", "score-can-pay", "score-reachable"].map(async (id) =>
      Number(await page.getByTestId(id).textContent())
    )
  );
  const total = Number(await page.getByTestId("score-total").textContent());
  expect(parts.reduce((a, b) => a + b, 0)).toBe(total);

  const items = page.getByTestId("evidence-item");
  const count = await items.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const item = items.nth(i);
    const points = Number(await item.getByTestId("evidence-points").textContent());
    if (points > 0) {
      await expect(item.getByTestId("evidence-link")).toHaveAttribute("href", /^https?:\/\//);
    }
  }

  // J6 contact
  await expect(page.getByTestId("contact-email")).toHaveText("owner@smile-dental.test");
  await expect(page.getByTestId("contact-email-status")).toHaveText(/valid/i);
  await expect(page.getByTestId("contact-source-link")).toHaveAttribute("href", /^https?:\/\//);
});

test("J7: Demand Watch shows a matching Freelancer project", async ({ page }) => {
  await signIn(page);
  await page.goto("/demand");
  await page.getByTestId("demand-refresh").click();
  const post = page.getByTestId("demand-row").filter({ hasText: "WhatsApp bot for my clinic" });
  await expect(post).toBeVisible();
  const match = Number(await post.getByTestId("demand-match").textContent());
  expect(match).toBeGreaterThanOrEqual(0.8);
  await expect(post.getByTestId("demand-link")).toHaveAttribute("href", /freelancer\.com\/projects\//);
});

test("J8: test alert works in mock mode", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByTestId("alert-test-telegram").click();
  await expect(page.getByTestId("alert-test-result")).toContainText(/sent \(mock\)/i);
});

test("J10: a run stops when the budget is used", async ({ page, request }) => {
  await signIn(page);
  await page.getByTestId("mission-row").filter({ hasText: MISSION_NAME }).click();
  await page.getByTestId("budget-serpapi").fill("0");
  await page.getByTestId("budget-serpapi").press("Enter");
  await page.getByTestId("mission-run").click();
  const final = await tickUntilDone(page, request);
  expect(final).toBe("Budget used");
});

test("J9: data is private without a session", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const res = await page.request.get("/api/leads");
  expect(res.status()).toBe(401);
  await page.goto("/leads");
  await expect(page).toHaveURL(/\/login/);
  await context.close();
});
