import { tapFinger } from "../design/haptics";
import { holdMoving } from "../design/stillness";
import { fingerHolds } from "../frame/finger";
import type { PageParts } from "../frame/parts";
import type { Paper } from "../writing/paper";
import type { HeldViews, Holding } from "./holding";
import { type LaidRow, placeFor } from "./landing";

/** What a hold needs of the page it's on, and of what shows over it while something is held. */
export type HoldHost = {
  paper: Paper;
  parts: PageParts;
  holding: Holding;
  /** Whether a finger on a row can take hold of it now. */
  isFree: () => boolean;
  /** The rows of the page as they're shown, top to bottom. */
  rows: () => { id: string; parentId: string; isItem: boolean }[];
  /** The last row in an item that isn't held. */
  lastIn: (itemId: string) => string | null;
  /** How many times larger than usual everything is drawn. */
  scale: number;
  /** How far down the screen the page can scroll something up to, clear of the bar. */
  top: number;
};

/** How long a finger rests on a row before it takes hold of it, in milliseconds. */
export const holdTakes = 380;

const staysWithin = 8;
const nearEdge = 70;
const scrollsPerSecond = 360;
const card = { above: 62, left: -20, right: 46, follows: 0.6, inside: 34, clear: 66, leans: -1.2 };

type Point = { x: number; y: number };

/** Lets a finger, or a mouse, take hold of the rows of a page, until what it gives is called. A row
 *  that's held follows it, and the page scrolls when it's near an edge. */
export function followHolds(host: HoldHost): () => void {
  const { holding, parts } = host;
  const page = parts.scroll;
  if (!page) return () => {};
  let pressed: { id: string; at: Point; pointer: number } | null = null;
  let point: Point = { x: 0, y: 0 };
  let wasMoved = false;
  let swallows = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopFollowing: (() => void) | null = null;

  const rowAt = (target: EventTarget | null) => {
    if (!(target instanceof Node)) return null;
    for (const { id, row } of parts.rows.values()) if (row?.contains(target)) return id;
    return null;
  };
  const release = () => {
    clearTimeout(timer);
    pressed = null;
    stopFollowing?.();
    stopFollowing = null;
  };
  const lift = () => {
    if (!pressed || !host.isFree()) return release();
    holding.lift(host.paper, pressed.id);
    if (!holding.held.get()) return release();
    swallows = true;
    wasMoved = false;
    fingerHolds.set(true);
    tapFinger();
    const isStill = holdMoving();
    const stop = follow(host, pressed.at, () => point);
    stopFollowing = () => {
      stop();
      isStill();
      fingerHolds.set(false);
    };
  };
  const press = (event: PointerEvent) => {
    swallows = false;
    if (!event.isPrimary || event.button !== 0 || pressed || !host.isFree()) return;
    const id = rowAt(event.target);
    if (id === null) return;
    point = { x: event.clientX, y: event.clientY };
    pressed = { id, at: point, pointer: event.pointerId };
    timer = setTimeout(lift, holdTakes);
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pressed?.pointer) return;
    const { at } = pressed;
    const isFar = Math.hypot(event.clientX - at.x, event.clientY - at.y) > staysWithin;
    if (!stopFollowing) {
      if (isFar) release();
      return;
    }
    wasMoved ||= isFar;
    point = { x: event.clientX, y: event.clientY };
  };
  const end = (event: PointerEvent) => {
    if (event.pointerId !== pressed?.pointer) return;
    const isHeld = stopFollowing !== null;
    release();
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
    if (id === null) holding.stop();
    else holding.toggle(id);
  };
  const keepStill = (event: Event) => {
    if (stopFollowing && event.cancelable) event.preventDefault();
  };
  const noMenu = (event: Event) => {
    if (pressed || holding.held.get()) event.preventDefault();
  };
  const stopFollowingHeld = holding.held.follow(() => {
    if (stopFollowing && !holding.held.get()) release();
  });
  page.addEventListener("pointerdown", press);
  page.addEventListener("click", click, true);
  page.addEventListener("touchmove", keepStill, { passive: false });
  page.addEventListener("contextmenu", noMenu);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  return () => {
    release();
    stopFollowingHeld();
    page.removeEventListener("pointerdown", press);
    page.removeEventListener("click", click, true);
    page.removeEventListener("touchmove", keepStill);
    page.removeEventListener("contextmenu", noMenu);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
  };
}

function follow(host: HoldHost, from: Point, pointer: () => Point): () => void {
  const { holding, scale, top } = host;
  const { views } = holding;
  const { scroll } = host.parts;
  let frame = 0;
  let before = performance.now();
  let looked = "";
  const each = (now: number) => {
    frame = requestAnimationFrame(each);
    const point = pointer();
    const passed = Math.min(50, now - before);
    before = now;
    const spacesTop = window.innerHeight - (views.spaces?.offsetHeight ?? 0);
    const wereInside = holding.held.get()?.wereInside ?? false;
    if (views.card) placeCard(views.card, { point, from, wereInside, spacesTop, scale });
    if (scroll) {
      const [high, low] = [top + nearEdge * scale, spacesTop - nearEdge * scale];
      const way = point.y < high ? -1 : point.y > low && point.y < spacesTop ? 1 : 0;
      if (way !== 0) scroll.scrollTop += (way * scrollsPerSecond * scale * passed) / 1000;
    }
    const looks = `${point.x} ${point.y} ${scroll?.scrollTop}`;
    if (looks === looked) return;
    looked = looks;
    const had = JSON.stringify(holding.over.get());
    holding.hover(point.y > spacesTop ? spaceUnder(views, point) : placeUnder(host, point, from));
    if (had !== "null" && had !== JSON.stringify(holding.over.get())) tapFinger();
  };
  frame = requestAnimationFrame(each);
  return () => cancelAnimationFrame(frame);
}

function placeCard(
  view: HTMLElement,
  held: { point: Point; from: Point; wereInside: boolean; spacesTop: number; scale: number },
) {
  const { point, from, wereInside, spacesTop, scale } = held;
  const across = (point.x - from.x + (wereInside ? card.inside * scale : 0)) * card.follows;
  const left = Math.max(card.left * scale, Math.min(card.right * scale, across));
  const down = Math.min(point.y - card.above * scale, spacesTop - card.clear * scale);
  view.style.transform = `translate(${left}px, ${down}px) rotate(${card.leans}deg)`;
  view.style.opacity = "1";
}

function placeUnder(host: HoldHost, point: Point, from: Point) {
  const held = host.holding.held.get();
  if (!held) return null;
  const isHeld = new Set(held.ids);
  const rows = host.rows().flatMap(({ id, parentId, isItem }): LaidRow[] => {
    const element = host.parts.rows.get(id)?.row;
    if (!element || isHeld.has(id) || isHeld.has(parentId)) return [];
    const { top, bottom } = element.getBoundingClientRect();
    return [{ id, parentId, isItem, top, bottom }];
  });
  const finger = { y: point.y, across: (point.x - from.x) / host.scale };
  const place = placeFor(host.paper.id, rows, finger, held, host.lastIn);
  const top = host.parts.scroll?.scrollTop ?? 0;
  return place && { place: { ...place, y: Math.round(place.y + top) } };
}

function spaceUnder({ tiles }: HeldViews, { x, y }: Point) {
  let nearest: { spaceId: string; far: number } | null = null;
  for (const [spaceId, tile] of tiles) {
    const { left, right, top, bottom } = tile.getBoundingClientRect();
    const far = Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
    if (!nearest || far < nearest.far) nearest = { spaceId, far };
  }
  return nearest && { spaceId: nearest.spaceId };
}
