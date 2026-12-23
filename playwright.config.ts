import { defineConfig, devices } from "@playwright/test";

// Loads .env.local into process.env for the test runner (Node 20.12+).
// Claude never reads this file; Playwright does at run time.
try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local: the spec will explain which variables are missing
}

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev:mock",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
