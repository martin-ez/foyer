import type { DayPlace } from "../calendar/held-on-days";
import { tapFinger } from "../design/haptics";
import { holdMoving } from "../design/stillness";
import { fingerHolds, holdTakes, staysWithin } from "../frame/finger";
import { followPointers } from "../frame/page-pointers";
import { leaveTaps, takeFinger } from "../frame/taken-finger";
import { usesMouse } from "../writing/desk";
import { isDots } from "../writing/row-pieces";
import { carriedAcross, carriedOnPage, type Point } from "./carried";
import type { Holding, Opener } from "./holding";
import type { PageRows } from "./place-under";

/** The hours that a phone shows in place of the list of the same day, once what's held rests on what
 *  opens them. */
export type HoursForList = Opener & {
  /** Whether they show now, so that the rows of the list can't be held. */
  areShown: () => boolean;
  /** What opens them, on the screen. */
  opener: () => HTMLElement | null;
  /** The hour at a point of the window, or null where there's none. */
  placeAt: (point: Point) => DayPlace | null;
};

/** What a hold needs of the page it's on, and of what shows over it while something is held. */
export type HoldHost = PageRows & {
  holding: Holding;
  /** Whether a finger on a row can take hold of it now. */
  isFree: () => boolean;
  /** Whether a row can be held by its dots, or chosen, even while someone types. */
  canTake: () => boolean;
  stopTyping: () => void;
  /** How far down the screen the page can scroll something up to, clear of the bar. */
  top: number;
  /** Whether the page is a column, so that what's held can go to the others and to what's beside
   *  them, and a mouse takes hold of rows by their dots alone. */
  isBeside: boolean;
  /** The hours that show in place of its list, on a page that has them. */
  hours: HoursForList | null;
};

const scrollsPerSecond = 360;
const dotsStay = 4;

const hosts = new Set<HoldHost>();

/** Lets a finger, or a mouse, take hold of the rows of a page, until what it gives is called. A row
 *  that's held follows it, and the page scrolls when it's near an edge. A row whose dots are only
 *  clicked is chosen, and so is one that's right-clicked. */
export function followHolds(host: HoldHost): () => void {
  const { holding, parts } = host;
  const page = parts.scroll;
  if (!page) return () => {};
  hosts.add(host);
  holding.papers.add(host.paper);
  let pressed: {
    id: string;
    at: Point;
    pointer: number;
    byDots: boolean;
    byMouse: boolean;
  } | null = null;
  let point: Point = { x: 0, y: 0 };
  let wasMoved = false;
  let swallows = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopFollowing: (() => void) | null = null;

  const rowAt = (target: EventTarget | null) => {
    if (!(target instanceof Node)) return null;
    for (const { id, row, isShownAgain } of parts.rows.values()) {
      if (!row?.contains(target)) continue;
      return !isShownAgain && holding.canHold(host.paper, id) ? id : null;
    }
    return null;
  };
  const isAllowed = (byDots: boolean) => (byDots ? host.canTake() : host.isFree());
  const release = () => {
    clearTimeout(timer);
    pressed = null;
    stopFollowing?.();
    stopFollowing = null;
  };
  const lift = () => {
    if (!pressed || !isAllowed(pressed.byDots)) return release();
    if (pressed.byDots) host.stopTyping();
    holding.lift(host.paper, pressed.id);
    if (!holding.held.get()) return release();
    swallows = true;
    wasMoved = false;
    fingerHolds.set("row");
    tapFinger();
    const isStill = holdMoving();
    const giveBack = takeFinger();
    const stop = follow(host, pressed, () => point);
    stopFollowing = () => {
      stop();
      giveBack();
      isStill();
      fingerHolds.set(null);
    };
  };
  const press = (event: PointerEvent) => {
    swallows = false;
    if (!event.isPrimary || event.button !== 0 || pressed) return;
    const byDots = isDots(event.target);
    const byMouse = event.pointerType === "mouse";
    const isForWords = !byDots && host.isBeside && byMouse;
    const id = isForWords || !isAllowed(byDots) ? null : rowAt(event.target);
    if (id === null) return;
    point = { x: event.clientX, y: event.clientY };
    pressed = { id, at: point, pointer: event.pointerId, byDots, byMouse };
    if (!byDots) timer = setTimeout(lift, holdTakes);
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pressed?.pointer) return;
    const { at, byDots } = pressed;
    const far = Math.hypot(event.clientX - at.x, event.clientY - at.y);
    if (!stopFollowing) {
      if (far <= (byDots ? dotsStay : staysWithin)) return;
      if (!byDots) return release();
      lift();
      wasMoved = true;
    }
    wasMoved ||= far > staysWithin;
    point = { x: event.clientX, y: event.clientY };
  };
  const end = (event: PointerEvent) => {
    if (event.pointerId !== pressed?.pointer) return;
    const isHeld = stopFollowing !== null;
    const { id, byDots } = pressed;
    release();
    if (!isHeld && byDots && event.type === "pointerup") {
      swallows = true;
      host.stopTyping();
      holding.pick(host.paper, id);
    }
    if (!isHeld) return;
    if (event.type === "pointerup") holding.letGo(wasMoved);
    else holding.stop();
  };
  const click = (event: MouseEvent) => {
    const chosen = holding.chosen.get();
    if (!swallows && !chosen) return;
    event.preventDefault();
    event.stopPropagation();
    if (swallows) {
      swallows = false;
      return;
    }
    const id = rowAt(event.target);
    if (id === null || chosen?.paper !== host.paper) holding.stop();
    else holding.toggle(id);
  };
  const keepStill = (event: Event) => {
    if (stopFollowing && event.cancelable) event.preventDefault();
  };
  const asked = (event: Event) => {
    if (pressed || holding.held.get()) return event.preventDefault();
    const id = rowToAskFor(event);
    if (id === null) return;
    event.preventDefault();
    host.stopTyping();
    if (!holding.chosen.get()?.ids.includes(id)) holding.choose(host.paper, id);
  };
  const rowToAskFor = ({ target }: Event) =>
    usesMouse() && host.canTake() && target !== document.activeElement ? rowAt(target) : null;
  const keepCaret = (event: MouseEvent) => {
    const asks = event.button === 2 && rowToAskFor(event) !== null;
    if (asks || holding.chosen.get()) event.preventDefault();
  };
  const stopFollowingHeld = holding.held.follow(() => {
    if (stopFollowing && !holding.held.get()) release();
  });
  page.addEventListener("pointerdown", press);
  page.addEventListener("click", click, true);
  page.addEventListener("touchmove", keepStill, { passive: false });
  page.addEventListener("mousedown", keepCaret);
  page.addEventListener("contextmenu", asked);
  const stops = [
    stopFollowingHeld,
    followPointers({ moved: move, ended: end }),
    leaveTaps(page, () => holding.chosen.get() !== null),
  ];
  return () => {
    release();
    for (const stop of stops) stop();
    hosts.delete(host);
    holding.papers.delete(host.paper);
    page.removeEventListener("pointerdown", press);
    page.removeEventListener("click", click, true);
    page.removeEventListener("touchmove", keepStill);
    page.removeEventListener("mousedown", keepCaret);
    page.removeEventListener("contextmenu", asked);
  };
}

function follow(
  host: HoldHost,
  { at, byMouse }: { at: Point; byMouse: boolean },
  pointer: () => Point,
): () => void {
  const { holding, scale } = host;
  const carried = host.isBeside
    ? carriedAcross(host, at, { pages: hosts, byMouse })
    : carriedOnPage(host, at);
  let frame = 0;
  let before = performance.now();
  let looked = "";
  const each = (now: number) => {
    frame = requestAnimationFrame(each);
    const point = pointer();
    const passed = Math.min(50, now - before);
    before = now;
    if (holding.views.card) carried.placeCard(holding.views.card, point);
    const { page, way } = carried.scrolls(point);
    if (page && way !== 0) page.scrollTop += (way * scrollsPerSecond * scale * passed) / 1000;
    const looks = `${point.x} ${point.y} ${page?.scrollTop}`;
    if (looks === looked) return;
    looked = looks;
    const had = holding.over.get();
    holding.hover(carried.over(point));
    if (had && had !== holding.over.get()) tapFinger();
  };
  frame = requestAnimationFrame(each);
  return () => cancelAnimationFrame(frame);
}
