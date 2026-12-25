import { expect, test } from "@playwright/test";
import {
  bundleBuildTimeout,
  goTo,
  openAddress,
  openAddressOf,
  openApp,
  titleOf,
  untilNothingMoves,
} from "./app";
import { oneViewport, onlyPhone, onlyWide } from "./browser";
import { apart, apartFrom, stillTopOf, topOf, untilGrainIsSharp, visible } from "./painted";
import { saveScreenshot } from "./screenshot";
import { member, signIn } from "./sign-in";

const aroundDab = { width: 120, height: 80 };

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

test("ticking an item makes its paint richer, and unticking makes it pale again", async ({
  page,
}, testInfo) => {
  const dab = { width: 60, height: 30 };
  await openApp(page);
  await openAddressOf(page, "Order the goose");
  await untilNothingMoves(page);
  await untilGrainIsSharp(page);
  const pale = await stillTopOf(page, dab);
  await page.getByRole("button", { name: "Tick Order the goose" }).last().click();
  await expect.poll(() => apartFrom(page, pale, dab)).toBeGreaterThan(0);
  await stillTopOf(page, dab);
  await saveScreenshot(page, testInfo, "item-ticked");
  await page.getByRole("button", { name: "Untick Order the goose" }).last().click();
  await expect.poll(() => apartFrom(page, pale, dab)).toBe(0);
});

test("the richer paint of a ticked item soaks in as time goes by", async ({ page }) => {
  await page.clock.install();
  await openApp(page);
  await openAddressOf(page, "Order the goose");
  await untilNothingMoves(page);
  await untilGrainIsSharp(page);
  const pale = await stillTopOf(page, aroundDab);
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  await page.getByRole("button", { name: "Tick Order the goose" }).last().click();
  await expect.poll(() => apartFrom(page, pale, aroundDab)).toBeGreaterThan(0);
  await page.clock.runFor(100);
  const wet = await stillTopOf(page, aroundDab);
  await page.clock.runFor(2_000);
  await expect.poll(() => apartFrom(page, wet, aroundDab)).toBeGreaterThan(visible);
});

test("a ticked item's paint is richer at once with Reduce Motion", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page);
  await openAddressOf(page, "Order the goose");
  await untilNothingMoves(page);
  await untilGrainIsSharp(page);
  const pale = await stillTopOf(page, aroundDab);
  await page.getByRole("button", { name: "Tick Order the goose" }).last().click();
  await expect
    .poll(() => apartFrom(page, pale, aroundDab), { intervals: [0] })
    .toBeGreaterThan(visible);
  const first = await topOf(page, aroundDab);
  await stillTopOf(page, aroundDab);
  expect(await apartFrom(page, first, aroundDab)).toBeLessThan(visible);
});

test(
  "the paint of a page with a dab can be seen in a phone's browser",
  {
    tag: onlyPhone,
  },
  async ({ page }, testInfo) => {
    await openApp(page);
    await openAddress(page, "new-key");
    await expect(titleOf(page, "New key")).toBeVisible();
    await stillTopOf(page);
    const aboveWords = async (x: number) => {
      const clip = { x, y: 6, width: 100, height: 22 };
      return (await page.screenshot({ clip })).toString("base64");
    };
    const paper = await aboveWords(290);
    expect(await apart(page, paper, await aboveWords(180))).toBeLessThan(visible);
    expect(await apart(page, paper, await aboveWords(20))).toBeGreaterThan(visible);
    await saveScreenshot(page, testInfo, "dab");
  },
);

test("shuffled paint is there at once with Reduce Motion", { tag: oneViewport }, async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openApp(page);
  await goTo(page, "Settings");
  await page.getByRole("link", { name: "Paint" }).click();
  await expect(titleOf(page, "Paint")).toBeVisible();
  const before = await stillTopOf(page);
  await page.getByRole("button", { name: "Shuffle" }).click();
  await expect.poll(() => apartFrom(page, before), { intervals: [0] }).toBeGreaterThan(visible);
  const first = await topOf(page);
  await stillTopOf(page);
  expect(await apartFrom(page, first)).toBeLessThan(visible);
});

test("a place looks the same after the window was narrower for a while", {
  tag: onlyWide,
}, async ({ page }) => {
  const size = page.viewportSize() ?? { width: 1194, height: 834 };
  await openApp(page);
  await goTo(page, "Inbox");
  await untilNothingMoves(page);
  const before = await stillTopOf(page);
  await page.setViewportSize({ width: 900, height: size.height });
  await untilNothingMoves(page);
  await stillTopOf(page);
  await page.setViewportSize(size);
  await untilNothingMoves(page);
  expect(await apart(page, before, await stillTopOf(page))).toBeLessThan(visible);
});

test("the page that connects an app has paint all along its top", {
  tag: onlyWide,
}, async ({ page }) => {
  await signIn(page, member, "/connect");
  await expect(titleOf(page, "Connect an app")).toBeVisible({ timeout: bundleBuildTimeout });
  const { width, height } = page.viewportSize() ?? { width: 1194, height: 834 };
  const strip = async (y: number) => {
    const clip = { x: 0, y, width, height: 80 };
    return (await page.screenshot({ clip })).toString("base64");
  };
  const paper = await strip(height - 80);
  await expect.poll(async () => apart(page, paper, await strip(0))).toBeGreaterThan(visible);
});

test("places are painted again after the browser takes the GPU back", {
  tag: oneViewport,
}, async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    const loses: (() => void)[] = [];
    Object.assign(window, { takeTheGpuBack: () => loses.splice(0).map((lose) => lose()).length });
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...asked: never) {
      const context = getContext.apply(this, asked) as RenderingContext | null;
      if (context instanceof WebGL2RenderingContext) {
        loses.push(() => context.getExtension("WEBGL_lose_context")?.loseContext());
      }
      return context;
    } as typeof getContext;
  });
  await openApp(page);
  const today = await stillTopOf(page);
  await goTo(page, "Inbox");
  await untilNothingMoves(page);
  const inbox = await stillTopOf(page);
  expect(await page.evaluate(() => Reflect.get(window, "takeTheGpuBack")())).toBeGreaterThan(0);
  await goTo(page, "Home");
  await untilNothingMoves(page);
  expect(await apart(page, today, await stillTopOf(page))).toBeGreaterThan(visible);
  await goTo(page, "Inbox");
  await untilNothingMoves(page);
  expect(await apart(page, inbox, await stillTopOf(page))).toBeLessThan(visible);
});

test(
  "each place still has its own colour in a browser that can't use the GPU",
  {
    tag: oneViewport,
  },
  async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...asked: never) {
        return asked[0] === "webgl2" ? null : getContext.apply(this, asked);
      } as typeof getContext;
    });
    await openApp(page);
    const today = await stillTopOf(page);
    await saveScreenshot(page, testInfo, "without-a-gpu");
    await goTo(page, "Inbox");
    await expect.poll(() => apartFrom(page, today)).toBeGreaterThan(visible);
  },
);
