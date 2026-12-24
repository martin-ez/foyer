import { expect, test } from "@playwright/test";
import { oneViewport, onlyWide } from "../browser";
import { saveScreenshot } from "../screenshot";
import { member, signIn } from "../sign-in";
import {
  bundleBuildTimeout,
  goTo,
  openAddressOf,
  openNewApp,
  titleOf,
  untilNothingMoves,
} from "./new-app";
import { apart, apartFrom, stillTopOf, topOf, visible } from "./painted";

test.beforeEach(() => {
  test.setTimeout(bundleBuildTimeout + 60_000);
});

test("ticking an item makes its paint richer, and unticking makes it pale again", async ({
  page,
}, testInfo) => {
  const dab = { width: 60, height: 30 };
  const slight = 4;
  await openNewApp(page);
  await openAddressOf(page, "Order the goose");
  await untilNothingMoves(page);
  const pale = await stillTopOf(page, dab);
  await page.getByRole("button", { name: "Tick Order the goose" }).last().click();
  await expect.poll(() => apartFrom(page, pale, dab)).toBeGreaterThan(slight);
  await stillTopOf(page, dab);
  await saveScreenshot(page, testInfo, "new-app-item-ticked");
  await page.getByRole("button", { name: "Untick Order the goose" }).last().click();
  await expect.poll(() => apartFrom(page, pale, dab)).toBeLessThan(slight);
});

test("shuffled paint is there at once with Reduce Motion", { tag: oneViewport }, async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openNewApp(page);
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
  await openNewApp(page);
  const before = await stillTopOf(page);
  await page.setViewportSize({ width: 900, height: size.height });
  await untilNothingMoves(page);
  await stillTopOf(page);
  await page.setViewportSize(size);
  await expect.poll(() => apartFrom(page, before)).toBeLessThan(visible);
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
  await openNewApp(page);
  const today = await stillTopOf(page);
  expect(await page.evaluate(() => Reflect.get(window, "takeTheGpuBack")())).toBeGreaterThan(0);
  await goTo(page, "Inbox");
  await expect.poll(() => apartFrom(page, today)).toBeGreaterThan(visible);
  await goTo(page, "Today");
  await expect.poll(() => apartFrom(page, today)).toBeLessThan(visible);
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
    await openNewApp(page);
    const today = await stillTopOf(page);
    await saveScreenshot(page, testInfo, "new-app-without-a-gpu");
    await goTo(page, "Inbox");
    await expect.poll(() => apartFrom(page, today)).toBeGreaterThan(visible);
  },
);
