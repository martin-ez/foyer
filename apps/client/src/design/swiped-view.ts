import type { RefObject } from "react";
import type { HostInstance } from "react-native";
import { keepFromFlinging } from "./keep-from-flinging";
import { elementOf } from "./moved-view";

const wheel = { turns: 30, restsAfter: 160 };

/** A `ref` that keeps the view shown now in `view`, as others take its place. `starts` hears of each
 *  one, and what it gives is called once that one is gone. A browser never takes a swipe on it as a
 *  scroll. */
export function followSwiped(
  view: RefObject<HostInstance | null>,
  starts: (element: HTMLElement) => () => void,
): (shown: HostInstance | null) => void {
  let stops = () => {};
  return (shown) => {
    stops();
    stops = () => {};
    view.current = shown;
    if (!shown) return;
    const element = elementOf(shown);
    const ends = [starts(element), keepFromFlinging(element)];
    stops = () => {
      for (const end of ends) end();
    };
  };
}

/** Turns once for each swipe on a trackpad over `element`, or roll of a mouse's wheel when it goes
 *  `byWheel` too, until what it gives is called. The browser never goes back or forward by one. */
export function turnByTrackpad(
  element: HTMLElement,
  turn: (by: number) => void,
  byWheel: () => boolean,
): () => void {
  let rolled = { by: 0, at: 0, hasTurned: false };
  const roll = (event: WheelEvent) => {
    const { deltaX, deltaY, ctrlKey: pinches, timeStamp } = event;
    if (pinches) return;
    const isAside = Math.abs(deltaX) >= Math.abs(deltaY);
    const by = isAside ? deltaX : byWheel() ? deltaY : 0;
    if (by !== 0) event.preventDefault();
    const isRested = timeStamp - rolled.at > wheel.restsAfter;
    const { by: before, hasTurned } = isRested ? { by: 0, hasTurned: false } : rolled;
    rolled = { by: before + by, at: timeStamp, hasTurned };
    if (hasTurned || Math.abs(rolled.by) < wheel.turns) return;
    rolled.hasTurned = true;
    turn(rolled.by > 0 ? 1 : -1);
  };
  element.addEventListener("wheel", roll, { passive: false });
  return () => element.removeEventListener("wheel", roll);
}
