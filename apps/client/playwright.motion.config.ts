import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { type MotionOptions, motionChecksBackend } from "./motion-checks/measure";
import { browser } from "./web-checks/browser";
import { checksHouseholdMembers } from "./web-checks/sign-in";

const storage = ".wrangler/motion-checks";
const settings = {
  HOUSEHOLD_MEMBERS: JSON.stringify(checksHouseholdMembers),
  DEV_SIGN_IN: "1",
  WEB_APP_DEV_SERVER: "",
};
const vars = Object.entries(settings)
  .map(([name, value]) => `--var '${name}:${value}'`)
  .join(" ");

const onTheGpu = {
  ...browser.launchOptions,
  channel: "chromium",
  args: ["--enable-gpu", "--ignore-gpu-blocklist"],
};

/** Measures how smoothly the web app moves, as deploys export it: in a phone's viewport with its
 *  main thread slowed to about a phone's, in an iPad's at this computer's speed, or, with
 *  `PHONE_OVER_USB=1`, in a phone's Chrome. One move at a time, drawn on the GPU as a device's is. */
export default defineConfig<MotionOptions>({
  testDir: "motion-checks",
  testMatch: "*.motion.ts",
  outputDir: "motion-checks/results/playwright",
  globalSetup: "./motion-checks/start.ts",
  globalTeardown: "./motion-checks/report.ts",
  reporter: "list",
  workers: 1,
  timeout: 240_000,
  use: { ...browser, launchOptions: onTheGpu, baseURL: motionChecksBackend, actionTimeout: 15_000 },
  projects:
    process.env.PHONE_OVER_USB === "1"
      ? [{ name: "phone over USB", use: { phoneOverUsb: true } }]
      : [
          {
            name: "phone",
            use: { ...devices["iPhone 15"], browserName: "chromium", cpuSlowdown: 4 },
          },
          { name: "ipad", use: { ...devices["iPad Pro 11 landscape"], browserName: "chromium" } },
        ],
  webServer: {
    command: `rm -rf ${storage} && pnpm exec wrangler dev --local --port ${new URL(motionChecksBackend).port} --persist-to ${storage} --assets '${path.join(__dirname, "motion-checks/export")}' ${vars}`,
    cwd: path.join(__dirname, "../server"),
    url: motionChecksBackend,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
