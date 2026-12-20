import { appendFileSync } from "node:fs";
import path from "node:path";
import { type BrowserContext, expect, type Page } from "@playwright/test";
import { captureButton, captureField, sendButton } from "../web-checks/capture";

/** The address of the open checks' backend, which serves the web app as deploys export it. */
export const openChecksBackend = "http://localhost:8791";

/** Where the open checks write what they measured: every open, one line each. */
export const resultsFolder = path.join(__dirname, "results");
export const opensFile = path.join(resultsFolder, "opens.jsonl");

/** A phone's network: its round trip in milliseconds, and how fast it downloads and uploads. */
export type Network = { name: string; latency: number; downKbps: number; upKbps: number };

/** The networks the open checks open the app on. */
export const networks: Network[] = [
  { name: "good 4G", latency: 80, downKbps: 10_000, upKbps: 3_000 },
  { name: "weak signal", latency: 150, downKbps: 1_600, upKbps: 750 },
];

/** How many times slower than this computer's the page's main thread runs: about a phone's. */
export const cpuSlowdown = 4;

/** How many times the open checks make each open, `OPEN_REPEATS` or 3. */
export const repeats = Number(process.env.OPEN_REPEATS ?? 3);

/** The opens the open checks measure: just signed in with nothing kept, from what the app keeps,
 *  and from what it keeps without a connection. */
export type Open = "first open" | "re-open" | "offline open";

/** One open, as `opensFile` keeps it: milliseconds from asking for the page until it first
 *  painted, until the Capture button showed, until the capture could add a typed task, and until
 *  CanvasKit had loaded; and the kilobytes the page downloaded by then. */
export type Opened = {
  network: string;
  open: Open;
  firstPaint: number;
  capture: number;
  canAdd: number;
  canvasKit: number;
  downloadedKB: number;
};

/** Opens the app in a new page of `context`, as `open` says, on `network`, then opens the capture
 *  and types a task's title as soon as it can, and waits for CanvasKit. Keeps what it measured in
 *  `opensFile`, prints the page's errors, and returns the page, still open. */
export async function measureOpen(
  context: BrowserContext,
  network: Network,
  open: Open,
): Promise<Page> {
  await context.setOffline(open === "offline open");
  const page = await context.newPage();
  await page.addInitScript(watchMilestones);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuSlowdown });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: network.latency,
    downloadThroughput: (network.downKbps * 1000) / 8,
    uploadThroughput: (network.upKbps * 1000) / 8,
  });
  page.on("pageerror", (error) => console.error(`${open} on ${network.name}: ${error.message}`));
  await page.goto("/", { waitUntil: "commit" });
  await captureButton(page, false).click({ timeout: 120_000 });
  await captureField(page).fill("Water the plants");
  await expect(sendButton(page)).toBeEnabled({ timeout: 120_000 });
  await page.waitForFunction(reached, null, { timeout: 120_000 });
  const opened: Opened = { network: network.name, open, ...(await page.evaluate(milestones)) };
  appendFileSync(opensFile, `${JSON.stringify(opened)}\n`);
  return page;
}

/** Waits until the open page's service worker has kept the app's files and answers the page. */
export async function filesKept(page: Page) {
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 300_000,
  });
}

function watchMilestones() {
  const marks: Record<string, number> = {};
  Object.defineProperty(window, "foyerOpenMarks", { value: marks });
  const look = () => {
    const now = Math.round(performance.now());
    if (!("capture" in marks) && document.querySelector('[role="button"][aria-label="Capture"]')) {
      marks.capture = now;
    }
    const add = document.querySelector(
      '[role="dialog"][aria-label="Capture"] [role="button"][aria-label="Add"]',
    );
    if (add && add.getAttribute("aria-disabled") !== "true") {
      marks.canAdd = now;
      return;
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

function reached() {
  const marks = Reflect.get(window, "foyerOpenMarks") as Record<string, number>;
  return "canAdd" in marks && performance.getEntriesByName("CanvasKit loaded").length > 0;
}

function milestones() {
  const marks = Reflect.get(window, "foyerOpenMarks") as { capture: number; canAdd: number };
  const canvasKit = performance.getEntriesByName("CanvasKit loaded")[0] as PerformanceMark;
  const firstPaint = performance.getEntriesByName("first-paint")[0];
  const entries = [
    ...performance.getEntriesByType("navigation"),
    ...performance.getEntriesByType("resource"),
  ] as PerformanceResourceTiming[];
  const downloaded = entries.reduce((sum, entry) => sum + entry.transferSize, 0);
  return {
    firstPaint: Math.round(firstPaint?.startTime ?? Number.NaN),
    capture: marks.capture,
    canAdd: marks.canAdd,
    canvasKit: Math.round(canvasKit.startTime),
    downloadedKB: Math.round(downloaded / 1024),
  };
}
