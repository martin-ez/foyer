import { appendFileSync } from "node:fs";
import path from "node:path";
import { type BrowserContext, type Page, test } from "@playwright/test";
import { checksHousehold, member } from "../web-checks/sign-in";
import { type Version, versionsToOpen } from "./versions";

/** Where the open checks write what they measured: every open, one line each. */
export const resultsFolder = path.join(__dirname, "results");
export const opensFile = path.join(resultsFolder, "opens.jsonl");

/** A phone's network: its round trip in milliseconds, and how fast it downloads and uploads. */
export type Network = { name: string; latency: number; downKbps: number; upKbps: number };

/** The networks the open checks open an app on. */
export const networks: Network[] = [
  { name: "good 4G", latency: 80, downKbps: 10_000, upKbps: 3_000 },
  { name: "weak signal", latency: 150, downKbps: 1_600, upKbps: 750 },
];

/** How many times slower than this computer's the page's main thread runs: about a phone's. */
export const cpuSlowdown = 4;

const versions = versionsToOpen();

/** How many times the open checks make each open: `OPEN_REPEATS`, or 3, or 6 of each version when
 *  they compare two, since small differences only show over more opens. */
export const repeats = Number(process.env.OPEN_REPEATS ?? (versions.length > 1 ? 6 : 3));

/** The opens the open checks measure: just signed in with nothing kept, from what the app keeps,
 *  and from what it keeps without a connection. */
export type Open = (typeof opens)[number];
const opens = ["first open", "re-open", "offline open"] as const;

/** Numbers the report shows, by the name of their column. Times are in milliseconds from asking
 *  for the page. */
export type Milestones = Record<string, number>;

/** One open, as `opensFile` keeps it. */
export type Opened = {
  app: string;
  version: string;
  network: string;
  open: Open;
  milestones: Milestones;
};

/** An app to open: the address it answers at, what watches its page from before it loads, and
 *  what uses the page as a person would until it's open, and gives when it got there. */
export type AppToOpen = {
  name: string;
  address: string;
  watch: () => void;
  untilOpen: (page: Page) => Promise<Milestones>;
};

/** Declares a check for each network that signs in with nothing kept, then makes every open of
 *  `app`, `repeats` times. With two versions, each open is made in both, one right after the
 *  other, and they take turns at going first, so that what slows the computer slows both. */
export function measureOpens(app: AppToOpen) {
  for (const network of networks) {
    test(`opens ${app.name} on ${network.name}`, async ({ browser }, testInfo) => {
      for (let time = 0; time < repeats; time++) {
        const signedIn = await Promise.all(
          versions.map(async (version) => {
            const use = { ...testInfo.project.use, baseURL: version.backend };
            const context = await browser.newContext(use);
            await context.request.get(
              `/auth/dev?email=${encodeURIComponent(member)}&household=${checksHousehold()}`,
            );
            return { version, context };
          }),
        );
        for (const [index, open] of opens.entries()) {
          const inTurn = (time + index) % 2 === 0 ? signedIn : signedIn.toReversed();
          for (const { version, context } of inTurn) {
            const page = await measureOpen(context, network, open, app, version);
            if (open === "first open") await untilFilesAreKept(page);
            await page.close();
          }
        }
        await Promise.all(signedIn.map(({ context }) => context.close()));
      }
    });
  }
}

async function untilFilesAreKept(page: Page): Promise<void> {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 300_000,
  });
}

async function measureOpen(
  context: BrowserContext,
  network: Network,
  open: Open,
  app: AppToOpen,
  version: Version,
): Promise<Page> {
  await context.setOffline(open === "offline open");
  const page = await context.newPage();
  await page.addInitScript(app.watch);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuSlowdown });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: network.latency,
    downloadThroughput: (network.downKbps * 1000) / 8,
    uploadThroughput: (network.upKbps * 1000) / 8,
  });
  page.on("pageerror", (error) =>
    console.error(`${open} on ${network.name}, ${version.name}: ${error.message}`),
  );
  await page.goto(app.address, { waitUntil: "commit" });
  const untilOpen = await app.untilOpen(page);
  const { firstPaint, downloadedKB } = await page.evaluate(paintAndDownloads);
  const milestones = {
    "first paint": firstPaint,
    ...untilOpen,
    "downloaded KB": downloadedKB,
  };
  const opened: Opened = {
    app: app.name,
    version: version.name,
    network: network.name,
    open,
    milestones,
  };
  appendFileSync(opensFile, `${JSON.stringify(opened)}\n`);
  return page;
}

function paintAndDownloads() {
  const firstPaint = performance.getEntriesByName("first-paint")[0];
  const entries = [
    ...performance.getEntriesByType("navigation"),
    ...performance.getEntriesByType("resource"),
  ] as PerformanceResourceTiming[];
  const downloaded = entries.reduce((sum, entry) => sum + entry.transferSize, 0);
  return {
    firstPaint: Math.round(firstPaint?.startTime ?? Number.NaN),
    downloadedKB: Math.round(downloaded / 1024),
  };
}
