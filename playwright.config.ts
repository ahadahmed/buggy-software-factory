import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { E2E_DATABASE_FILE } from "./e2e/database";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// With BASE_URL the tests run against a deployment. Without it they build the
// app and run it locally on its own database file.
const baseURL = process.env.BASE_URL;
const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

if (baseURL && !secret) {
  throw new Error(
    "VERCEL_AUTOMATION_BYPASS_SECRET is required to test a deployment.",
  );
}

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  // Locally every test starts from an empty database, so they take turns. On a
  // deployment each test uses cards with its own names.
  fullyParallel: false,
  workers: baseURL ? undefined : 1,
  use: {
    baseURL: baseURL ?? "http://localhost:3200",
    // Locally use the installed Chrome. CI installs Playwright's Chromium.
    channel: process.env.CI ? undefined : "chrome",
  },
  webServer: baseURL
    ? undefined
    : {
        command: "npm run build && npm run start -- --port 3200",
        url: "http://localhost:3200",
        timeout: 180_000,
        env: {
          // Not "production" or "preview", so the app and the migration use
          // the local file below, whatever .env files hold.
          VERCEL_ENV: "development",
          LOCAL_DATABASE_FILE: E2E_DATABASE_FILE,
        },
      },
});
