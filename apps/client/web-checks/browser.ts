import { existsSync } from "node:fs";
import {
  type BrowserContext,
  chromium,
  devices,
  type PlaywrightTestConfig,
} from "@playwright/test";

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

/** Keeps Expo's badge off the pages of `context`: a lightning bolt that fades in and out on all of
 *  them whenever a file of the project changes, over what a check looks at. */
export async function withoutExpoBadge(context: BrowserContext) {
  await context.addInitScript(() => {
    const styles = new CSSStyleSheet();
    styles.replaceSync(".__expo_fast_refresh { display: none !important }");
    document.adoptedStyleSheets.push(styles);
  });
}

/** The tag of a check whose behaviour doesn't depend on the screen, such as how a change syncs,
 *  which runs in the iPad's viewport only, unless `CHECK_EVERY_VIEWPORT=1` asks for both. */
export const oneViewport = "@one-viewport";

/** The tags of a check of what only a wide screen does, such as columns, and of what only a phone
 *  does, such as a swipe from its edge. */
export const onlyWide = "@only-wide";
export const onlyPhone = "@only-phone";

const notOnPhone = process.env.CHECK_EVERY_VIEWPORT === "1" ? [onlyWide] : [onlyWide, oneViewport];

/** The viewports the web checks run in, an iPad's and a phone's, named for screenshots. */
export const viewports = [
  {
    name: "ipad",
    use: { ...devices["iPad Pro 11 landscape"], browserName: "chromium" },
    grepInvert: new RegExp(onlyPhone),
  },
  {
    name: "phone",
    use: { ...devices["iPhone 15"], browserName: "chromium" },
    grepInvert: new RegExp(notOnPhone.join("|")),
  },
] satisfies PlaywrightTestConfig["projects"];
