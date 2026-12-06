import { existsSync } from "node:fs";
import { chromium, devices, type PlaywrightTestConfig } from "@playwright/test";

const cloudSessionChromium = "/opt/pw-browsers/chromium";
const pinnedChromiumIsMissing = !existsSync(chromium.executablePath());
const executablePath =
  pinnedChromiumIsMissing && existsSync(cloudSessionChromium) ? cloudSessionChromium : undefined;

/** The browser the web checks run in: Playwright's Chromium, or a cloud session's when
 *  Playwright's isn't there. */
export const browser = {
  browserName: "chromium",
  launchOptions: { executablePath },
} satisfies PlaywrightTestConfig["use"];

/** The tag of a check whose behaviour doesn't depend on the screen, such as how a change syncs,
 *  which runs in the iPad's viewport only, unless `CHECK_EVERY_VIEWPORT=1` asks for both. */
export const oneViewport = "@one-viewport";

/** The viewports the web checks run in, an iPad's and a phone's, named for screenshots. */
export const viewports = [
  { name: "ipad", use: { ...devices["iPad Pro 11 landscape"], browserName: "chromium" } },
  {
    name: "phone",
    use: { ...devices["iPhone 15"], browserName: "chromium" },
    grepInvert: process.env.CHECK_EVERY_VIEWPORT === "1" ? undefined : new RegExp(oneViewport),
  },
] satisfies PlaywrightTestConfig["projects"];
