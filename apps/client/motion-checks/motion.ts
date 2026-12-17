import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test as base, chromium, expect, type Locator, type Page } from "@playwright/test";
import { captureField, captureSheet, closeCapture, openCapture } from "../web-checks/capture";
import {
  allCardsHeading,
  backToTheCards,
  card,
  cardNames,
  fingerOn,
  middleOf,
  openCard,
  upToDateAmongTheCards,
} from "../web-checks/moving";
import { member } from "../web-checks/sign-in";
import { boxOf, closeItem, dayInBrowser, openDetails, openFromList } from "../web-checks/tasks";
import { type Motion, motionsIn, type TraceEvent, worstGapOf } from "./frames";

/** The address of the motion checks' backend, which serves the web app as deploys export it. */
export const motionChecksBackend = "http://localhost:8790";

/** Where the motion checks write each move's trace, which Chrome's DevTools open, and the numbers
 *  of every move they measured, one line each. */
export const resultsFolder = path.join(__dirname, "results");
export const motionsFile = path.join(resultsFolder, "motions.jsonl");

/** What a project of the motion checks measures on: how many times slower than this computer's
 *  the page's main thread runs, and whether it's a phone's Chrome reached over USB. */
export type MotionOptions = { cpuSlowdown: number; phoneOverUsb: boolean };

/** A move to measure. `prepare` sets it up, untimed; `act` makes it, with the touches or the
 *  finger's moves that start it, and nothing else; `arrived` expects where it ends, once measured. */
export type Move = {
  prepare?: () => Promise<void>;
  act: () => Promise<void>;
  arrived: () => Promise<void>;
  /** The worst gap the move may have in each viewport, where it stutters more than `gapBudget`
   *  today: a debt to pay off, never a goal. */
  budget?: Partial<Record<Viewport, number>>;
};

/** The viewports the motion checks measure in. A phone reached over USB counts as a phone. */
export type Viewport = "phone" | "ipad";

/** The worst gap a move may have, in milliseconds, as the median of the times it's made: three
 *  frames at 60 Hz, past which a person sees it jump. */
export const gapBudget = 50;

/** One measured move, as `motionsFile` keeps it, with the worst gap it may have and what drew it:
 *  the renderer WebGL reports, such as the computer's GPU, or SwiftShader drawing in software. */
export type Measured = {
  project: string;
  cpuSlowdown: number;
  move: string;
  budget: number;
  drawnBy: string;
  motions: Motion[];
};

const categories = [
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
  "toplevel",
  "blink.user_timing",
  "latencyInfo",
  "v8.execute",
  ...(process.env.MOTION_PROFILE === "1" ? ["disabled-by-default-v8.cpu_profiler"] : []),
];
const windowPrefix = "motion #";
const repeats = Number(process.env.MOTION_REPEATS ?? 5);

/** The motion checks' test: `page` is the phone's Chrome when the project says so, and `measure`
 *  makes a move once to warm up, then `repeats` times while Chrome traces it. */
export const test = base.extend<
  MotionOptions & { measure: (name: string, move: Move) => Promise<Motion[]> }
>({
  cpuSlowdown: [1, { option: true }],
  phoneOverUsb: [false, { option: true }],
  page: async ({ page, phoneOverUsb }, use) => {
    if (!phoneOverUsb) return use(page);
    const phone = await chromium.connectOverCDP("http://localhost:9222");
    const [chrome] = phone.contexts();
    if (!chrome) throw new Error("The phone's Chrome has no window to open a tab in");
    const tab = await chrome.newPage();
    await use(tab);
    await tab.close();
  },
  measure: async ({ page, cpuSlowdown }, use, testInfo) => {
    await use(async (name, move) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: cpuSlowdown });
      await makeMove(page, move, null);
      const browser = page.context().browser();
      if (!browser) throw new Error("The page has no browser to trace");
      await browser.startTracing(page, { categories });
      for (let time = 1; time <= repeats; time++) {
        await makeMove(page, move, `${windowPrefix}${time}`);
      }
      const trace = await browser.stopTracing();
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      const folder = path.join(resultsFolder, testInfo.project.name);
      mkdirSync(folder, { recursive: true });
      writeFileSync(path.join(folder, `${slug(name)}.json`), trace);
      const { traceEvents } = JSON.parse(trace.toString()) as { traceEvents: TraceEvent[] };
      const motions = motionsIn(traceEvents, windowPrefix);
      expect(motions, "every move made while tracing is in the trace").toHaveLength(repeats);
      const viewport: Viewport = testInfo.project.name.startsWith("phone") ? "phone" : "ipad";
      const budget = move.budget?.[viewport] ?? gapBudget;
      const drawnBy = await page.evaluate(rendererOfWebGl);
      const measured: Measured = {
        project: testInfo.project.name,
        cpuSlowdown,
        move: name,
        budget,
        drawnBy,
        motions,
      };
      appendFileSync(motionsFile, `${JSON.stringify(measured)}\n`);
      await testInfo.attach(name, {
        body: JSON.stringify(motions, null, 2),
        contentType: "application/json",
      });
      expect(
        worstGapOf(motions),
        `the worst gap of "${name}", in milliseconds, drawn by ${drawnBy}`,
      ).toBeLessThanOrEqual(budget);
      return motions;
    });
  },
});

function rendererOfWebGl(): string {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  const renderer = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "no WebGL";
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return renderer;
}

async function makeMove(page: Page, move: Move, window: string | null) {
  await move.prepare?.();
  await page.evaluate(stillFor, 300);
  await page.evaluate(watchChanges);
  await move.act();
  await page.evaluate(measureUntilStill, { window, still: 400 });
  await move.arrived();
}

type Watch = { start: number; last: number; observer: MutationObserver };

function watchChanges() {
  const host = window as unknown as { motionWatch?: Watch };
  const start = performance.now();
  const watch: Watch = {
    start,
    last: start,
    observer: new MutationObserver(() => {
      watch.last = performance.now();
    }),
  };
  watch.observer.observe(document.body, {
    attributes: true,
    childList: true,
    characterData: true,
    subtree: true,
  });
  host.motionWatch = watch;
}

async function measureUntilStill({
  window: name,
  still,
}: {
  window: string | null;
  still: number;
}) {
  const watch = (window as unknown as { motionWatch: Watch }).motionWatch;
  await new Promise<void>((resolve) => {
    const look = () => {
      const now = performance.now();
      if (document.getAnimations().some((animation) => animation.playState === "running")) {
        watch.last = now;
      }
      if (now - watch.last >= still || now - watch.start > 10_000) resolve();
      else setTimeout(look, 50);
    };
    look();
  });
  watch.observer.disconnect();
  if (name)
    performance.measure(name, { start: watch.start, end: Math.max(watch.last, watch.start + 1) });
}

async function stillFor(still: number) {
  await new Promise<void>((resolve) => {
    let last = performance.now();
    const started = last;
    const observer = new MutationObserver(() => {
      last = performance.now();
    });
    observer.observe(document.body, { attributes: true, childList: true, subtree: true });
    const look = () => {
      const now = performance.now();
      if (document.getAnimations().some(({ playState }) => playState === "running")) last = now;
      if (now - last >= still || now - started > 10_000) {
        observer.disconnect();
        resolve();
      } else setTimeout(look, 50);
    };
    look();
  });
}

/** Waits until nothing on the page has moved for a while, as a person would before touching it. */
export async function untilStill(page: Page) {
  await page.evaluate(stillFor, 300);
}

/** Where what `locator` finds lies once nothing on the page has moved for a while, to touch it. */
export async function restingBoxOf(page: Page, locator: Locator) {
  await untilStill(page);
  return boxOf(locator);
}

/** The middle of what `locator` finds once nothing on the page has moved for a while. */
export async function restingMiddleOf(page: Page, locator: Locator) {
  return middleOf(await restingBoxOf(page, locator));
}

/** Taps `at` with a finger, as a phone or an iPad does. */
export async function tap(page: Page, at: { x: number; y: number }) {
  const finger = await fingerOn(page);
  await finger.down(at);
  await finger.up(60);
}

/** Slides `finger` from `from` to `to` and lifts it, in twelve moves a screen's frame apart, as a
 *  finger does. */
export async function slide(
  page: Page,
  finger: Awaited<ReturnType<typeof fingerOn>>,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  await finger.down(from);
  for (let step = 1; step <= 12; step++) {
    await page.waitForTimeout(16);
    await finger.move({
      x: from.x + ((to.x - from.x) * step) / 12,
      y: from.y + ((to.y - from.y) * step) / 12,
    });
  }
  await finger.up();
}

/** The size of the page's window, which a phone reached over USB doesn't tell Playwright. */
export function sizeOf(page: Page): Promise<{ width: number; height: number }> {
  return page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
}

/** The spaces the motion checks' household holds besides the Inbox and the Calendar, with what each
 *  has to do, as a household's would: about a screen's worth of tasks. */
export const spaces = {
  House: [
    "Call the plumber about the kitchen tap",
    "Change the bedroom light bulb",
    "Clean the gutters",
    "Book the boiler service",
    "Fix the wobbly chair",
    "Hang the hallway mirror",
    "Sort the recycling",
    "Water the plants",
  ],
  Groceries: [
    "Oat milk",
    "Eggs",
    "Bread",
    "Apples",
    "Coffee beans",
    "Rice",
    "Tomatoes",
    "Washing-up liquid",
  ],
} as const;

const inbox = [
  "Reply to the school about the trip",
  "Renew the car insurance",
  "Pick up the dry cleaning",
  "Send the birthday card",
  "Return the library books",
  "Look up summer camps",
];

let household = "";

/** Signs in to the household the motion checks share in this project's run, filling it first, the
 *  first time, with spaces of tasks, House's dated a day apart from three days ago to three ahead.
 *  Signs in as `email`, another of the checks' members, once it's filled. */
export async function openHousehold(page: Page, email = member) {
  const first = household === "";
  if (first && email !== member) throw new Error("The household is filled by its first member");
  if (first) household = `motion-${test.info().project.name}-${Date.now()}`;
  await page.goto(
    `${motionChecksBackend}/auth/dev?email=${encodeURIComponent(email)}&household=${household}`,
  );
  if (first) await fill(page);
  await upToDateAmongTheCards(page);
}

async function fill(page: Page) {
  await expect(backToTheCards(page)).toBeVisible({ timeout: 60_000 });
  for (const [name, kind] of [
    ["House", "personal"],
    ["Groceries", "shared"],
  ] as const) {
    await showCards(page);
    await page.getByRole("button", { name: "New space" }).click();
    await page.getByLabel("Space name").fill(name);
    await page.getByRole("button", { name: `Create ${kind}` }).click();
    await expect(card(page, name)).toBeAttached();
    await page.evaluate(stillFor, 300);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(allCardsHeading(page)).toBeHidden();
  }
  await openCard(page, "Inbox");
  await captureTasks(page, inbox);
  for (const [name, tasks] of Object.entries(spaces)) {
    await openCard(page, name);
    await captureTasks(page, tasks);
  }
  await openCard(page, "House");
  for (const [index, title] of spaces.House.slice(0, 7).entries()) {
    const days = index - 3;
    await page.evaluate(stillFor, 300);
    await openFromList(page, title);
    await page.evaluate(stillFor, 300);
    await openDetails(page, title);
    await page.evaluate(stillFor, 300);
    await page.getByLabel("Date", { exact: true }).fill((await dayInBrowser(page, days)).date);
    await page.getByRole("button", { name: "Save" }).click();
    await page.evaluate(stillFor, 300);
    await closeItem(page, title);
  }
}

/** Adds the tasks `titles` to the view in front with the capture, as the household is filled. */
export async function captureTasks(page: Page, titles: readonly string[]) {
  await openCapture(page);
  for (const title of titles) {
    await captureField(page).fill(title);
    await captureField(page).press("Enter");
    await expect(captureSheet(page).getByRole("status")).toContainText(`“${title}” is in`);
  }
  await closeCapture(page);
}

/** Shows all the cards, unless they're shown. */
export async function showCards(page: Page) {
  if ((await allCardsHeading(page).count()) > 0) return;
  await backToTheCards(page).click();
  await expect(allCardsHeading(page)).toBeAttached();
}

/** Opens the card `name` among all the cards, from wherever the app is, unless its view is in
 *  front already. */
export async function inView(page: Page, name: string) {
  const front = page.getByRole("heading", { name, exact: true });
  if ((await allCardsHeading(page).count()) === 0 && (await front.count()) > 0) return;
  await showCards(page);
  if (await cardNames(page).isVisible()) {
    await cardNames(page).getByRole("tab", { name, exact: true }).click();
  }
  await card(page, name).click();
  await expect(allCardsHeading(page)).toBeHidden();
}

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
