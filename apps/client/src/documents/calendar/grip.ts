import { tapFinger } from "../design/haptics";
import { holdMoving } from "../design/stillness";
import { calendarHoldTakes, fingerHolds, staysWithin } from "../frame/finger";
import { followKeysFirst } from "../frame/page-keys";
import { followPointers } from "../frame/page-pointers";
import { takeFinger } from "../frame/taken-finger";

const mouseTakes = 4;

/** A point of the window. */
export type Point = { x: number; y: number };

/** What a finger or a mouse that came down on something does with it. */
export type Gripped = {
  /** Takes hold of it, and says whether it could. */
  lift: () => boolean;
  /** Whether a mouse that moved to a point takes hold of it, when moving a little isn't enough. */
  isLifted?: (at: Point) => boolean;
  /** Follows the finger, on every frame. */
  follow: (at: Point) => void;
  /** Lets go of it: where it is, or not `dropped`, where it was. */
  letGo: (dropped: boolean) => void;
};

/** Holds things on a page: a finger takes hold of one once it stayed on it for a moment, and a mouse
 *  once it moved. Escape lets go of it where it was. */
export class Grip {
  #stop: (() => void) | null = null;
  #holds = false;
  #isSpent = false;
  #onlyStopped = false;

  /** Whether the last press only ended what someone was doing, as what `guard` is given says. */
  get onlyStopped(): boolean {
    return this.#onlyStopped;
  }

  /** Follows a finger or a mouse that came down on something, until it lets go. What it holds is
   *  carried over `window`. */
  press(event: PointerEvent, window: HTMLElement, gripped: Gripped) {
    this.#stop?.();
    if (event.button !== 0 || this.#isSpent) return;
    const { pointerId } = event;
    const byMouse = event.pointerType === "mouse";
    const from = { x: event.clientX, y: event.clientY };
    let at = from;
    let frame = 0;
    let still = () => {};
    const lift = () => {
      if (!gripped.lift()) return end(false);
      this.#holds = true;
      this.#isSpent = true;
      tapFinger();
      window.setPointerCapture(pointerId);
      const [isStill, giveBack] = [holdMoving(), takeFinger()];
      still = () => {
        isStill();
        giveBack();
        fingerHolds.set(null);
      };
      fingerHolds.set("date");
      const follow = () => {
        gripped.follow(at);
        frame = requestAnimationFrame(follow);
      };
      follow();
    };
    const timer = byMouse ? undefined : setTimeout(lift, calendarHoldTakes);
    const end = (dropped: boolean) => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      still();
      stopHearing();
      stopHearingKeys();
      this.#stop = null;
      if (!this.#holds) return;
      this.#holds = false;
      gripped.letGo(dropped);
    };
    const moved = (now: PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      at = { x: now.clientX, y: now.clientY };
      if (this.#holds) return;
      const far = Math.hypot(at.x - from.x, at.y - from.y);
      const isLifted = gripped.isLifted ? gripped.isLifted(at) : far > mouseTakes;
      if (byMouse && isLifted) lift();
      else if (!byMouse && far > staysWithin) end(false);
    };
    const ended = (now: PointerEvent) => {
      if (now.pointerId === pointerId) end(now.type === "pointerup");
    };
    const stopHearing = followPointers({ moved, ended });
    const stopHearingKeys = followKeysFirst(({ key }) => {
      const letsGo = key === "Escape" && this.#holds;
      if (letsGo) end(false);
      return letsGo;
    });
    this.#stop = () => end(false);
  }

  /** Keeps the page from scrolling, and what's under the finger from being pressed, while something
   *  is held over `window`, until what it gives is called. `stops` says whether a press only ends what
   *  someone was doing, and so does nothing else. */
  guard(window: HTMLElement, stops = (_: PointerEvent) => false): () => void {
    const stopsScroll = (event: Event) => {
      if (this.#holds) event.preventDefault();
    };
    const touched = (event: PointerEvent) => {
      this.#onlyStopped = stops(event);
      this.#isSpent = this.#onlyStopped;
    };
    const stopsPress = (event: Event) => {
      if (!this.#isSpent) return;
      this.#isSpent = false;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("touchmove", stopsScroll, { passive: false });
    window.addEventListener("contextmenu", stopsScroll);
    window.addEventListener("pointerdown", touched, true);
    window.addEventListener("click", stopsPress, true);
    return () => {
      window.removeEventListener("touchmove", stopsScroll);
      window.removeEventListener("contextmenu", stopsScroll);
      window.removeEventListener("pointerdown", touched, true);
      window.removeEventListener("click", stopsPress, true);
      this.#stop?.();
    };
  }
}
