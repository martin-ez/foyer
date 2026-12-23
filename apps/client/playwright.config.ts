import path from "node:path";
import { defineConfig } from "@playwright/test";
import { checksBackendAt, expoServerAddress } from "./web-checks/addresses";
import { browser, viewports } from "./web-checks/browser";
import { checksHouseholdMembers, checksRestoreToken } from "./web-checks/sign-in";

const backend = checksBackendAt(8788);
const webDevServer = expoServerAddress();

const checksStorage = ".wrangler/web-checks";
const checksSettings = {
  HOUSEHOLD_MEMBERS: JSON.stringify(checksHouseholdMembers),
  DEV_SIGN_IN: "1",
  WEB_APP_DEV_SERVER: webDevServer,
  CLOUDFLARE_ANALYTICS_TOKEN: "",
  CLOUDFLARE_ACCOUNT_ID: "",
  RESTORE_TOKEN: checksRestoreToken,
};
const checksVars = Object.entries(checksSettings)
  .map(([name, value]) => `--var '${name}:${value}'`)
  .join(" ");

/** Checks the web app in an iPad's and a phone's viewport, against a backend of the checks' own,
 *  with an empty household for each check and its own settings whatever `.dev.vars` says. Starts
 *  Expo's server on `RCT_METRO_PORT`, which Expo reads too, or reuses the one already there. */
export default defineConfig({
  testDir: "web-checks",
  testMatch: "*.check.ts",
  outputDir: "web-checks/results",
  reporter: "list",
  use: { ...browser, baseURL: backend, screenshot: "only-on-failure" },
  projects: viewports,
  webServer: [
    {
      command: "pnpm --filter @foyer/client web",
      url: webDevServer,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: `rm -rf ${checksStorage} && pnpm dev --port ${new URL(backend).port} --persist-to ${checksStorage} ${checksVars}`,
      cwd: path.join(__dirname, "../server"),
      url: backend,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
