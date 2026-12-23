import { tapFinger } from "../design/haptics";
import { movesAreInstant } from "../design/reduced-motion";
import { holdMoving } from "../design/stillness";
import { paces } from "../design/tokens";
import { fingerHolds, holdTakes, staysWithin } from "./finger";

/** A list whose rows someone can put in another order, all as tall as each other. */
export type OrderHost = {
  list: HTMLElement;
  rows: ReadonlyMap<string, HTMLElement>;
  scale: number;
  /** The rows that can move, in the order they're in. */
  ids: () => readonly string[];
  /** Called when a row is taken hold of, and with null once it's let go of. */
  holds: (id: string | null) => void;
  /** Called when a row is let go of after another one, or first for null, or where it was for
   *  undefined, with how far down the screen each row was seen. */
  dropped: (
    id: string,
    after: string | null | undefined,
    tops: ReadonlyMap<string, number>,
  ) => void;
};

/** Where a row goes that's dragged `by` points in a list whose rows are `height` tall: its new index
 *  among them. */
export function indexAfter(from: number, by: number, height: number, count: number): number {
  return Math.max(0, Math.min(count - 1, from + Math.round(by / height)));
}

/** The one a row goes after once it's at `to` among the others, null when it's first, or undefined
 *  where it was already. */
export function rowBefore(ids: readonly string[], from: number, to: number) {
  if (from === to) return undefined;
  const others = ids.filter((_, index) => index !== from);
  return others[to - 1] ?? null;
}

const nearEdge = 60;
const scrollsPerSecond = 300;

/** Lets a finger, or a mouse, that rests on a row take hold of it and drag it to another place, until
 *  what it gives is called. The others make room for it. With the keyboard, Alt and an arrow move the
 *  row that has the focus. */
export function followOrder({ list, rows, scale, ids, holds, dropped }: OrderHost): () => void {
  let pressed: { id: string; x: number; y: number; pointer: number } | null = null;
  let held: { from: number; to: number; height: number; scrolled: number } | null = null;
  let y = 0;
  let swallows = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let letGo = () => {};

  const idOf = (target: EventTarget | null) =>
    target instanceof Node ? ids().find((id) => rows.get(id)?.contains(target)) : undefined;
  const glides = `transform ${paces.row.duration}ms cubic-bezier(${paces.row.curve.join()})`;
  const place = (now: number, before: number) => {
    if (!pressed || !held) return;
    const scroller = scrollerOf(list);
    const { top, bottom } = scroller.getBoundingClientRect();
    const way = y < top + nearEdge * scale ? -1 : y > bottom - nearEdge * scale ? 1 : 0;
    scroller.scrollTop += (way * scrollsPerSecond * scale * Math.min(50, now - before)) / 1000;
    const { from, height, scrolled } = held;
    const by = y - pressed.y + scroller.scrollTop - scrolled;
    const to = indexAfter(from, by, height, ids().length);
    if (to !== held.to) tapFinger();
    held.to = to;
    ids().forEach((id, index) => {
      const row = rows.get(id);
      if (!row) return;
      const isPassed = index > from ? index <= to : index >= to;
      const makesRoom = index === from || !isPassed ? 0 : index > from ? -height : height;
      row.style.transform = `translateY(${index === from ? by : makesRoom}px)`;
    });
    frame = requestAnimationFrame((then) => place(then, now));
  };
  const lift = () => {
    const from = ids().indexOf(pressed?.id ?? "");
    const row = rows.get(pressed?.id ?? "");
    if (from < 0 || !row) return release();
    held = { from, to: from, height: row.offsetHeight, scrolled: scrollerOf(list).scrollTop };
    swallows = true;
    fingerHolds.set(true);
    tapFinger();
    const still = holdMoving();
    for (const [id, each] of rows) {
      each.style.position = "relative";
      each.style.zIndex = id === pressed?.id ? "1" : "0";
      each.style.transition = id === pressed?.id || movesAreInstant() ? "none" : glides;
    }
    frame = requestAnimationFrame((now) => place(now, now));
    holds(pressed?.id ?? null);
    letGo = () => {
      holds(null);
      cancelAnimationFrame(frame);
      still();
      fingerHolds.set(false);
      for (const each of rows.values()) {
        each.style.position = "";
        each.style.zIndex = "";
        each.style.transition = "";
      }
      letGo = () => {};
    };
  };
  const release = () => {
    clearTimeout(timer);
    pressed = null;
    held = null;
    letGo();
  };
  const press = (event: PointerEvent) => {
    swallows = false;
    if (!event.isPrimary || event.button !== 0 || pressed) return;
    const id = idOf(event.target);
    if (id === undefined || ids().length < 2) return;
    y = event.clientY;
    pressed = { id, x: event.clientX, y, pointer: event.pointerId };
    timer = setTimeout(lift, holdTakes);
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pressed?.pointer) return;
    y = event.clientY;
    const strayed = Math.hypot(event.clientX - pressed.x, y - pressed.y);
    if (!held && strayed > staysWithin) release();
  };
  const end = (event: PointerEvent) => {
    if (event.pointerId !== pressed?.pointer) return;
    const { id } = pressed;
    if (!held) return release();
    const { from, to } = held;
    const tops = new Map([...rows].map(([each, row]) => [each, row.getBoundingClientRect().top]));
    const after = event.type === "pointerup" ? rowBefore(ids(), from, to) : undefined;
    release();
    dropped(id, after, tops);
  };
  const click = (event: MouseEvent) => {
    if (!swallows) return;
    swallows = false;
    event.preventDefault();
    event.stopPropagation();
  };
  const keepStill = (event: Event) => {
    if (held && event.cancelable) event.preventDefault();
  };
  const noMenu = (event: Event) => {
    if (pressed) event.preventDefault();
  };
  const key = (event: KeyboardEvent) => {
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    const id = idOf(event.target);
    if (!event.altKey || by === undefined || id === undefined) return;
    event.preventDefault();
    const from = ids().indexOf(id);
    const after = rowBefore(ids(), from, indexAfter(from, by, 1, ids().length));
    const tops = new Map([...rows].map(([each, row]) => [each, row.getBoundingClientRect().top]));
    if (after !== undefined) dropped(id, after, tops);
  };
  list.addEventListener("pointerdown", press);
  list.addEventListener("click", click, true);
  list.addEventListener("touchmove", keepStill, { passive: false });
  list.addEventListener("contextmenu", noMenu);
  list.addEventListener("keydown", key);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
  return () => {
    release();
    list.removeEventListener("pointerdown", press);
    list.removeEventListener("click", click, true);
    list.removeEventListener("touchmove", keepStill);
    list.removeEventListener("contextmenu", noMenu);
    list.removeEventListener("keydown", key);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
  };
}

function scrollerOf(list: HTMLElement): HTMLElement {
  for (let at = list.parentElement; at; at = at.parentElement) {
    if (at.scrollHeight > at.clientHeight && getComputedStyle(at).overflowY !== "visible")
      return at;
  }
  return document.documentElement;
}
