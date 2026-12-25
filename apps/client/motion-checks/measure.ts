import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test as base, chromium, expect, type Page } from "@playwright/test";
import { checksBackendAt } from "../web-checks/addresses";
import { type Motion, medianOf, motionsIn, type TraceEvent } from "./frames";

/** The address of the motion checks' backend, which serves the web app as deploys export it. */
export const motionChecksBackend = checksBackendAt(8790);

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
  /** How long the finger first rests on something, in milliseconds, before the app takes hold of it
   *  or the finger sets off, when the move starts with that: its response counts from then. */
  hold?: number;
  /** The worst gap the move may have in each viewport, where it stutters more than `gapBudget`
   *  today: a debt to pay off, never a goal. */
  budget?: Partial<Record<Viewport, number>>;
  /** The response the move may have in each viewport, where it takes longer than `responseBudget`
   *  today: a debt to pay off, never a goal. */
  responseBudget?: Partial<Record<Viewport, number>>;
};

/** The viewports the motion checks measure in. A phone reached over USB counts as a phone. */
export type Viewport = "phone" | "ipad";

/** The worst gap a move may have, in milliseconds, as the median of the times it's made: three
 *  frames at 60 Hz, past which a person sees it jump. */
export const gapBudget = 50;

/** The longest a move may take to show anything, in milliseconds, as the median of the times it's
 *  made: past it, a tap no longer feels answered. */
export const responseBudget = 200;

/** How long a finger rests on what it holds, in milliseconds: longer than the app waits before it
 *  takes hold of it. A move can't ask the page whether it has, since that would be measured too. */
export const restsToHold = 450;

/** One measured move, as `motionsFile` keeps it, with the worst gap and the response it may have,
 *  and what drew it: the renderer WebGL reports, such as the computer's GPU, or SwiftShader drawing
 *  in software. */
export type Measured = {
  project: string;
  cpuSlowdown: number;
  move: string;
  budget: number;
  responseBudget: number;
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
  measure: async ({ page, cpuSlowdown, phoneOverUsb }, use, testInfo) => {
    if (!phoneOverUsb) await showWholePage(page);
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
      const motions = motionsIn(traceEvents, windowPrefix, move.hold);
      expect(motions, "every move made while tracing is in the trace").toHaveLength(repeats);
      const viewport: Viewport = testInfo.project.name.startsWith("phone") ? "phone" : "ipad";
      const budget = move.budget?.[viewport] ?? gapBudget;
      const answersIn = move.responseBudget?.[viewport] ?? responseBudget;
      const drawnBy = await page.evaluate(rendererOfWebGl);
      const measured: Measured = {
        project: testInfo.project.name,
        cpuSlowdown,
        move: name,
        budget,
        responseBudget: answersIn,
        drawnBy,
        motions,
      };
      appendFileSync(motionsFile, `${JSON.stringify(measured)}\n`);
      await testInfo.attach(name, {
        body: JSON.stringify(motions, null, 2),
        contentType: "application/json",
      });
      expect
        .soft(
          medianOf(motions, ({ response }) => response),
          `the response of "${name}", in milliseconds, drawn by ${drawnBy}`,
        )
        .toBeLessThanOrEqual(answersIn);
      expect
        .soft(
          medianOf(motions, ({ longestGap }) => longestGap),
          `the worst gap of "${name}", in milliseconds, drawn by ${drawnBy}`,
        )
        .toBeLessThanOrEqual(budget);
      return motions;
    });
  },
});

const browserBars = 200;

async function showWholePage(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const { width, height } = await sizeOf(page);
  const { windowId } = await cdp.send("Browser.getWindowForTarget");
  const bounds = { width: Math.max(width, 500), height: height + browserBars };
  await cdp.send("Browser.setWindowBounds", { windowId, bounds });
  await cdp.detach();
}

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

type Watch = { start: number; last: number; observer: MutationObserver; scrolled: () => void };

function watchChanges() {
  const host = window as unknown as { motionWatch?: Watch };
  const start = performance.now();
  const watch: Watch = {
    start,
    last: start,
    observer: new MutationObserver(() => {
      watch.last = performance.now();
    }),
    scrolled: () => {
      watch.last = performance.now();
    },
  };
  watch.observer.observe(document.body, {
    attributes: true,
    childList: true,
    characterData: true,
    subtree: true,
  });
  document.addEventListener("scroll", watch.scrolled, { capture: true, passive: true });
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
  document.removeEventListener("scroll", watch.scrolled, { capture: true });
  if (name)
    performance.measure(name, { start: watch.start, end: Math.max(watch.last, watch.start + 1) });
}

/** Waits, in the page, until nothing on it has moved for `still` milliseconds. */
export async function stillFor(still: number) {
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

/** The size of the page's window, which a phone reached over USB doesn't tell Playwright. */
export function sizeOf(page: Page): Promise<{ width: number; height: number }> {
  return page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
}

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
