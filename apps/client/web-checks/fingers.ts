import { expect, type Locator, type Page } from "@playwright/test";
import { boxOf } from "./tasks";

/** Measures a page as it's zoomed, such as how far apart two of its hours lie on the screen. */
export type Measure = () => Promise<number>;

/** Waits until `measure` stops changing, as a page settles, and gives where it settled. */
export async function still(measure: Measure): Promise<number> {
  let was = Number.NaN;
  await expect
    .poll(
      async () => {
        const now = await measure();
        const steady = Math.abs(now - was) < 0.01;
        was = now;
        return steady;
      },
      { intervals: [300], timeout: 10_000 },
    )
    .toBe(true);
  return was;
}

/** The value `share` of the way from `from` to `to`. */
export function between(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

/** Expects `now` to be within 1% of `like`. */
export function expectAt(now: number, like: number) {
  expect(Math.abs(now - like) / like).toBeLessThan(0.01);
}

/** Zooms `sheet` with two fingers until `measure` gives about `to`. */
export async function zoomTo(page: Page, sheet: Locator, measure: Measure, to: number) {
  const now = await measure();
  await moveFingersApart(page, sheet, 60, (60 * to) / now);
}

/** Moves two fingers on the middle of what shows of `on`, such as a page or a day on it, from
 *  `from` to `to` points either side of it, and lifts them: once they've held still, so the page
 *  settles by where they left it, or at once when they `flick`, so it goes on at their speed. */
export async function moveFingersApart(
  page: Page,
  on: Locator,
  from: number,
  to: number,
  { flick = false }: { flick?: boolean } = {},
) {
  const box = await boxOf(on);
  const screen = page.viewportSize() ?? { width: box.x + box.width, height: box.y + box.height };
  const shown = {
    left: Math.max(0, box.x),
    top: Math.max(0, box.y),
    right: Math.min(screen.width, box.x + box.width),
    bottom: Math.min(screen.height, box.y + box.height),
  };
  const middle = { x: (shown.left + shown.right) / 2, y: (shown.top + shown.bottom) / 2 };
  const fingers = (apart: number) => [
    { x: middle.x - apart, y: middle.y, id: 1 },
    { x: middle.x + apart, y: middle.y, id: 2 },
  ];
  const touch = await page.context().newCDPSession(page);
  const start = Date.now();
  const send = (
    type: "touchStart" | "touchMove" | "touchEnd",
    apart: number | null,
    afterMs: number,
  ) =>
    touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: apart === null ? [] : fingers(apart),
      timestamp: (start + afterMs) / 1000,
    });
  const steps = 10;
  const stepMs = 16;
  await send("touchStart", from, 0);
  for (let step = 1; step <= steps; step++) {
    await send("touchMove", from + ((to - from) * step) / steps, step * stepMs);
  }
  if (!flick) await page.waitForTimeout(heldStillFor);
  await send("touchEnd", null, steps * stepMs + (flick ? stepMs / 2 : heldStillFor));
  await touch.detach();
}

/** How long fingers hold still before lifting for their speed not to count, a little longer than
 *  `stillMovingWithinMs`. */
const heldStillFor = 150;
