import type { Page } from "@playwright/test";
import { fingerOn } from "./new-app";

/** A place on the screen, in points from its top-left corner. */
export type Place = { x: number; y: number };

const steps = 10;
const frame = 16;
const holds = 450;

/** A finger that takes hold of things, and moves as fast as `drag` says. */
export type HoldingFinger = {
  press: (at: Place) => Promise<void>;
  /** Presses until what's under the finger is taken hold of. */
  hold: (at: Place) => Promise<void>;
  drag: (to: Place, time?: number) => Promise<void>;
  lift: () => Promise<void>;
};

/** One finger to hold and drag things on the page with. */
export async function holdingFingerOn(page: Page): Promise<HoldingFinger> {
  const { down, moveTo, up } = await fingerOn(page);
  let now: Place = { x: 0, y: 0 };
  const finger: HoldingFinger = {
    async press(at) {
      now = at;
      await down(at.x, at.y);
    },
    async hold(at) {
      await finger.press(at);
      await page.waitForTimeout(holds);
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
    lift: up,
  };
  return finger;
}
