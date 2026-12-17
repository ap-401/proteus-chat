import { defineConfig, devices } from "@playwright/test";

/**
 * E2E smoke configuration. Full journeys run against a deployed preview with
 * real IdP/DynamoDB/S3/AI Gateway; the contract and journey suites under
 * tests/integration/ run without cloud dependencies.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: "http://127.0.0.1:3000/sign-in",
        reuseExistingServer: true,
        timeout: 120_000,
      },
});