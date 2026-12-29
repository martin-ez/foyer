import { fingerHolds, swipeTakesHold } from "../frame/finger";
import { followPointers } from "../frame/page-pointers";
import { takeFinger } from "../frame/taken-finger";
import { leftEdge } from "./left-edge";
import type { Steps } from "./steps";
import { holdMoving } from "./stillness";

const beforeWhatsPressed = { capture: true };

/** What moves steps by the fingers on a view. */
export type StepFingers = {
  /** Lets go of a finger that moves them, for something else to take it. */
  drop: () => void;
  stop: () => void;
};

/** Moves `steps` with a finger that swipes across `element`. One that comes down on what `isOnSteps`
 *  while they move by themselves holds them where they are, and presses nothing there. */
export function followStepFingers(
  element: HTMLElement,
  steps: Steps,
  isOnSteps: (target: Node) => boolean,
): StepFingers {
  let end: ((letsGoAt: number | null) => void) | null = null;
  let swallows = false;
  const press = (event: PointerEvent) => {
    if (end) return;
    swallows = false;
    const { pointerId, clientX, clientY, timeStamp } = event;
    if (event.pointerType === "mouse" || clientX < leftEdge || fingerHolds.get() !== null) return;
    const began = { x: clientX, time: timeStamp };
    let giveBack: (() => void)[] | null = null;
    const hold = (from: number) => {
      swallows = true;
      fingerHolds.set("sheet");
      giveBack = [holdMoving(), takeFinger()];
      steps.hold(began, from);
    };
    const moved = (now: PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      const across = now.clientX - clientX;
      if (!giveBack) {
        if (Math.abs(across) < swipeTakesHold) return;
        const isDown = Math.abs(now.clientY - clientY) > Math.abs(across);
        if (isDown || fingerHolds.get() !== null) return end?.(null);
        hold(clientX + Math.sign(across) * swipeTakesHold);
      }
      steps.follow({ x: now.clientX, time: now.timeStamp });
    };
    const ended = (now: PointerEvent) => {
      if (now.pointerId === pointerId) end?.(now.type === "pointerup" ? now.timeStamp : null);
    };
    const stopHearing = followPointers({ moved, ended });
    end = (letsGoAt) => {
      end = null;
      stopHearing();
      if (!giveBack) return;
      if (letsGoAt === null) steps.rest();
      else steps.letGo(letsGoAt);
      for (const give of giveBack) give();
      fingerHolds.set(null);
    };
    if (!steps.isRunning || !isOnSteps(event.target as Node)) return;
    event.stopPropagation();
    hold(clientX);
  };
  const click = (event: Event) => {
    if (!swallows) return;
    swallows = false;
    event.preventDefault();
    event.stopPropagation();
  };
  element.addEventListener("pointerdown", press, beforeWhatsPressed);
  element.addEventListener("click", click, beforeWhatsPressed);
  const drop = () => end?.(null);
  return {
    drop,
    stop: () => {
      drop();
      element.removeEventListener("pointerdown", press, beforeWhatsPressed);
      element.removeEventListener("click", click, beforeWhatsPressed);
    },
  };
}
