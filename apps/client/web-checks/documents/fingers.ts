import type { Page } from "@playwright/test";

/** A place on the screen, in points from its top-left corner. */
export type Place = { x: number; y: number };

const steps = 10;
const frame = 16;
const holds = 450;

/** A finger on the screen, which moves as fast as `drag` says. */
export type Finger = {
  press: (at: Place) => Promise<void>;
  /** Presses until what's under the finger is taken hold of. */
  hold: (at: Place) => Promise<void>;
  drag: (to: Place, time?: number) => Promise<void>;
  lift: () => Promise<void>;
};

/** One finger to move over the page. */
export async function fingerOn(page: Page): Promise<Finger> {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at: Place | null) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
  let now: Place = { x: 0, y: 0 };
  const finger: Finger = {
    async press(at) {
      now = at;
      await touch("touchStart", at);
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
        await touch("touchMove", now);
        await page.waitForTimeout(frame);
      }
    },
    async lift() {
      await touch("touchEnd", null);
    },
  };
  return finger;
}
