import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { openChecksBackend } from "./open-checks/measure";
import { browser } from "./web-checks/browser";
import { checksHouseholdMembers } from "./web-checks/sign-in";

const storage = ".wrangler/open-checks";
const settings = {
  HOUSEHOLD_MEMBERS: JSON.stringify(checksHouseholdMembers),
  DEV_SIGN_IN: "1",
  WEB_APP_DEV_SERVER: "",
};
const vars = Object.entries(settings)
  .map(([name, value]) => `--var '${name}:${value}'`)
  .join(" ");

/** Measures how long the web app takes to open, as deploys export it, in a phone's viewport with
 *  its main thread slowed to about a phone's, drawn on the GPU as a phone's is. */
export default defineConfig({
  testDir: "open-checks",
  testMatch: "*.open.ts",
  outputDir: "open-checks/results/playwright",
  globalSetup: "./open-checks/start.ts",
  globalTeardown: "./open-checks/report.ts",
  reporter: "list",
  workers: 1,
  timeout: 1_200_000,
  use: {
    ...browser,
    launchOptions: {
      ...browser.launchOptions,
      channel: "chromium",
      args: ["--enable-gpu", "--ignore-gpu-blocklist"],
    },
    baseURL: openChecksBackend,
  },
  projects: [{ name: "phone", use: { ...devices["iPhone 15"], browserName: "chromium" } }],
  webServer: {
    command: `rm -rf ${storage} && pnpm exec wrangler dev --port ${new URL(openChecksBackend).port} --persist-to ${storage} --assets '${path.join(__dirname, "open-checks/export")}' ${vars}`,
    cwd: path.join(__dirname, "../server"),
    url: openChecksBackend,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
