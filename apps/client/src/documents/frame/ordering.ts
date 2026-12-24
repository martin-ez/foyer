import { tapFinger } from "../design/haptics";
import { holdMoving } from "../design/stillness";
import { fingerHolds, holdTakes, staysWithin } from "./finger";
import { MakingRoom } from "./making-room";
import { followPointers } from "./page-pointers";
import { indexAfter, rowBefore } from "./row-order";
import { scrollerAround } from "./scroller";
import { takeFinger } from "./taken-finger";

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

const nearEdge = 60;
const scrollsPerSecond = 300;

/** Lets a finger, or a mouse, that rests on a row take hold of it and drag it to another place, until
 *  what it gives is called. The others make room for it. With the keyboard, Alt and an arrow move the
 *  row that has the focus. */
export function followOrder({ list, rows, scale, ids, holds, dropped }: OrderHost): () => void {
  let pressed: { id: string; x: number; y: number; pointer: number } | null = null;
  let held: {
    from: number;
    to: number;
    height: number;
    scrolled: number;
    room: MakingRoom;
  } | null = null;
  let y = 0;
  let swallows = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let letGo = () => {};

  const idOf = (target: EventTarget | null) =>
    target instanceof Node ? ids().find((id) => rows.get(id)?.contains(target)) : undefined;
  const place = (now: number, before: number) => {
    if (!pressed || !held) return;
    const scroller = scrollerAround(list);
    const { top, bottom } = scroller.getBoundingClientRect();
    const way = y < top + nearEdge * scale ? -1 : y > bottom - nearEdge * scale ? 1 : 0;
    scroller.scrollTop += (way * scrollsPerSecond * scale * Math.min(50, now - before)) / 1000;
    const { from, height, scrolled, room } = held;
    const by = y - pressed.y + scroller.scrollTop - scrolled;
    const to = indexAfter(from, by, height, ids().length);
    if (to !== held.to) tapFinger();
    held.to = to;
    ids().forEach((id, index) => {
      const isPassed = index > from ? index <= to : index >= to;
      const makesRoom = index === from || !isPassed ? 0 : index > from ? -height : height;
      room.put(id, index === from ? by : makesRoom);
    });
    frame = requestAnimationFrame((then) => place(then, now));
  };
  const lift = () => {
    const id = pressed?.id ?? "";
    const from = ids().indexOf(id);
    const row = rows.get(id);
    if (from < 0 || !row) return release();
    const room = new MakingRoom(rows, id);
    const { scrollTop: scrolled } = scrollerAround(list);
    held = { from, to: from, height: row.offsetHeight, scrolled, room };
    swallows = true;
    fingerHolds.set(true);
    tapFinger();
    const still = holdMoving();
    const giveBack = takeFinger();
    frame = requestAnimationFrame((now) => place(now, now));
    holds(id);
    letGo = () => {
      holds(null);
      cancelAnimationFrame(frame);
      giveBack();
      still();
      fingerHolds.set(false);
      room.stop();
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
    const { from, to, room } = held;
    const tops = room.tops(list);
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
  const stop = followPointers({ moved: move, ended: end });
  return () => {
    release();
    stop();
    list.removeEventListener("pointerdown", press);
    list.removeEventListener("click", click, true);
    list.removeEventListener("touchmove", keepStill);
    list.removeEventListener("contextmenu", noMenu);
    list.removeEventListener("keydown", key);
  };
}
