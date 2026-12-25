import { expect, type Page } from "@playwright/test";
import { fingerOn } from "./app";

/** A place on the screen, in points from its top-left corner. */
export type Place = { x: number; y: number };

const steps = 10;
const frame = 16;

/** A finger that takes hold of things, and moves as fast as `drag` says. */
export type HoldingFinger = {
  press: (at: Place) => Promise<void>;
  /** Presses until what's under the finger, called `name`, is taken hold of: until a copy of it
   *  shows that goes with the finger. */
  hold: (at: Place, name: string) => Promise<void>;
  drag: (to: Place, time?: number) => Promise<void>;
  /** Moves as a slow finger would, and rests at the end. */
  slideTo: (to: Place) => Promise<void>;
  lift: () => Promise<void>;
};

/** One finger to hold and drag things on the page with. */
export async function holdingFingerOn(page: Page): Promise<HoldingFinger> {
  const { down, moveTo, slideTo, up } = await fingerOn(page);
  let now: Place = { x: 0, y: 0 };
  const finger: HoldingFinger = {
    async press(at) {
      now = at;
      await down(at.x, at.y);
    },
    async hold(at, name) {
      const shown = page.locator(":not([inert] *)").and(page.getByText(name, { exact: true }));
      const before = await shown.count();
      await finger.press(at);
      const message = `“${name}” is lifted off the page`;
      await expect.poll(() => shown.count(), { message, intervals: [50] }).toBe(before + 1);
    },
    async drag(to, time = steps * frame) {
      const from = now;
      const count = Math.round(time / frame);
      for (let step = 1; step <= count; step++) {
        const share = step / count;
        now = { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
        await moveTo(now.x, now.y);
        await page.waitForTimeout(frame);
      }
    },
    async slideTo(to) {
      await slideTo(to.x, to.y);
      now = to;
    },
    lift: up,
  };
  return finger;
}
