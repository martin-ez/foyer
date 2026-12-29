import type { Point } from "./grip";
import type { DayPlace } from "./held-on-days";

/** The view that days side by side are seen within, when it doesn't show all of those drawn. */
export type Within = { readonly current: HTMLElement | null };

/** The hours of a day on the screen. */
export type HoursGround = {
  over: "hours";
  day: string;
  element: HTMLElement;
  firstHour: number;
  /** How tall an hour is, in points. */
  hourTall: number;
  /** What scrolls the hours. */
  scroll: () => HTMLElement | null;
  within?: Within | undefined;
};

/** Something on the screen that's a place of the days: the hours of a day, its heading, a day of the
 *  month, or the list beside the hours of today. */
export type DayGround =
  | HoursGround
  | {
      over: "heading" | "month" | "list";
      day: string;
      element: HTMLElement;
      within?: Within | undefined;
    };

const grounds = new Set<DayGround>();

const nearEnds = 40;
const scrollsBy = 6;
const lastMinute = 24 * 60 - 1;

/** Notes a place of the days that's on the screen, until what it gives is called. */
export function addGround(ground: DayGround): () => void {
  grounds.add(ground);
  return () => grounds.delete(ground);
}

/** The place of the days at a point of the window, or with `isNear`, the closest one: beside the
 *  list, the hours at the same height. Null where there's none. */
export function placeAt(point: Point, isNear = false): DayPlace | null {
  for (const ground of grounds) {
    const { over, day, element } = ground;
    if (over === "hours" || (over === "list" && !isNear)) continue;
    if (isIn(boxOf(element), point) && isSeen(ground)) return { over, day };
  }
  const found = nearestHours(point.x);
  if (!found) return null;
  const { ground, far } = found;
  const box = inSight(ground);
  if (!isNear && (far > 0 || point.y < box.top || point.y > box.bottom)) return null;
  return hourAt(ground, Math.min(box.bottom, Math.max(box.top, point.y)));
}

/** The place of the hours of a day that's this far down the window. */
export function hourAt(
  { day, element, firstHour, hourTall }: Omit<HoursGround, "over" | "scroll" | "within">,
  y: number,
): DayPlace {
  const at = ((y - element.getBoundingClientRect().top) / hourTall + firstHour) * 60;
  return { over: "hours", day, at: Math.min(lastMinute, Math.max(0, at)) };
}

/** Scrolls the hours under a point near their ends, once it's gone that way `from` where it was. */
export function scrollHours(point: Point, from: Point) {
  const { ground } = nearestHours(point.x) ?? {};
  const scroll = ground?.scroll();
  if (!scroll) return;
  const { top, bottom } = scroll.getBoundingClientRect();
  if (point.y < top + nearEnds && point.y < from.y) scroll.scrollTop -= scrollsBy;
  else if (point.y > bottom - nearEnds && point.y > from.y) scroll.scrollTop += scrollsBy;
}

/** A part of the window. */
export type Box = { left: number; right: number; top: number; bottom: number };

/** Where an element is in the window. */
export function boxOf(element: HTMLElement): Box {
  return element.getBoundingClientRect();
}

/** Whether a point is in a part of the window. */
export function isIn({ left, right, top, bottom }: Box, { x, y }: Point): boolean {
  return left <= x && x <= right && top <= y && y <= bottom;
}

function nearestHours(x: number): { ground: HoursGround; far: number } | null {
  let nearest: { ground: HoursGround; far: number } | null = null;
  for (const ground of grounds) {
    if (ground.over !== "hours" || !isSeen(ground)) continue;
    const { left, right } = boxOf(ground.element);
    const far = Math.max(left - x, x - right, 0);
    if (!nearest || far < nearest.far) nearest = { ground, far };
  }
  return nearest;
}

function isSeen({ element, within }: DayGround): boolean {
  if (!within?.current) return true;
  const [box, around] = [boxOf(element), boxOf(within.current)];
  const middle = (box.left + box.right) / 2;
  return around.left <= middle && middle <= around.right;
}

function inSight({ element, scroll, within }: HoursGround): Box {
  const box = boxOf(element);
  const around = [scroll(), within?.current].flatMap((window) => (window ? [boxOf(window)] : []));
  return {
    ...box,
    top: Math.max(box.top, ...around.map(({ top }) => top)),
    bottom: Math.min(box.bottom, ...around.map(({ bottom }) => bottom)),
  };
}
