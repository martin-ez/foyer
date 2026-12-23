import type { Motion } from "../design/motion";
import { Motion as Move } from "../design/motion";
import { track } from "../design/moved-look";
import { holdMoving } from "../design/stillness";
import { paces } from "../design/tokens";
import { leftEdge } from "../design/turning";
import { type Bounds, keptIn, type Point, unzoomed, type Zoom, zoomedTo } from "./zoom";

/** An opened picture and what's around it, for fingers to move. */
export type Handled = {
  /** What takes the fingers, as large as the room there is for the picture. */
  stage: HTMLElement;
  /** Moves all the pictures to the side, from 1 at the one before to -1 at the one after. */
  across: Motion;
  /** Moves them down, in points. */
  down: Motion;
  /** The picture that enlarges, and what its zoom stays within. */
  picture: () => HTMLElement | null;
  bounds: () => Bounds;
  canTurn: (by: 1 | -1) => boolean;
  /** Told once another picture takes the place of this one, `at` that far to the side of it. */
  turned: (by: 1 | -1, at: number) => void;
  close: () => void;
};

const takesHold = 8;
const turnsPast = 40;
const closesPast = 60;
const quick = 0.4;
const speedOver = 100;
const resists = 3;
const twice = { within: 300, near: 40, enlarges: 2.5 };
const wheel = { turns: 30, pause: 160, enlarges: 100 };

type Way = "across" | "down" | "around" | "pinch" | "nowhere";

/** Lets fingers, a trackpad or a mouse move an opened picture: to the side for the one beside it,
 *  down to put it back, and enlarge it by pinching or tapping twice. Gives what turns to another
 *  picture, and what stops it all. */
export function followFingers(handled: Handled): { turn: (by: 1 | -1) => void; stop: () => void } {
  const { stage, across, down, bounds, canTurn, close } = handled;
  const fingers = new Map<number, Point>();
  let zoom: Zoom = unzoomed;
  let gliding: (() => void) | null = null;
  let way: Way | null = null;
  let from = { point: { x: 0, y: 0 }, apart: 1, zoom, atEdge: false, across: 0, down: 0 };
  let turning: 1 | -1 | null = null;
  let lately: (Point & { at: number })[] = [];
  let tapped: (Point & { at: number }) | null = null;
  let isStill: (() => void) | null = null;
  let rolled = { by: 0, at: 0, hasTurned: false };

  const show = (next: Zoom) => {
    gliding?.();
    zoom = next;
    const { scale, x, y } = next;
    const view = handled.picture();
    if (view) view.style.transform = scale === 1 ? "" : `translate(${x}px, ${y}px) scale(${scale})`;
  };
  const glide = (next: Zoom) => {
    const [before, view] = [zoom, handled.picture()];
    show(next);
    if (!view) return;
    const motion = new Move(0);
    const release = motion.bind(view, {
      translateX: track(before.x, next.x),
      translateY: track(before.y, next.y),
      scale: track(before.scale, next.scale),
    });
    gliding = () => {
      gliding = null;
      motion.set(1);
      release();
    };
    motion.to(1, paces.turn, () => show(next));
  };
  const turn = (by: 1 | -1) => {
    if (!canTurn(by)) return across.to(0, paces.turn);
    show(unzoomed);
    turning = by;
    across.to(-by, paces.turn, () => {
      turning = null;
      handled.turned(by, 0);
    });
  };
  const caught = () => {
    down.set(down.value);
    const at = across.value;
    across.set(at);
    if (turning === null) return at;
    const by = turning;
    turning = null;
    handled.turned(by, at + by);
    return at + by;
  };
  const inStage = ({ clientX, clientY }: { clientX: number; clientY: number }): Point => {
    const { left, top, width, height } = stage.getBoundingClientRect();
    return { x: clientX - left - width / 2, y: clientY - top - height / 2 };
  };
  const between = () => {
    const [one = { x: 0, y: 0 }, two = one] = [...fingers.values()];
    const point = { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2 };
    return { point, apart: Math.max(1, Math.hypot(one.x - two.x, one.y - two.y)) };
  };
  const begin = (atEdge: boolean) => {
    from = { ...between(), zoom, atEdge, across: caught(), down: down.value };
    way = fingers.size > 1 ? "pinch" : null;
    lately = [];
    if (way !== "pinch") return;
    across.to(0, paces.turn);
    down.to(0, paces.turn);
    isStill ??= holdMoving();
  };
  const wayOf = (x: number, y: number): Way => {
    if (zoom.scale > 1) return "around";
    if (Math.abs(x) > Math.abs(y)) return from.atEdge && x > 0 ? "nowhere" : "across";
    return y > 0 ? "down" : "nowhere";
  };

  const press = (event: PointerEvent) => {
    if (event.button !== 0 || fingers.size > 1) return;
    fingers.set(event.pointerId, inStage(event));
    stage.setPointerCapture(event.pointerId);
    begin(event.clientX < leftEdge);
  };
  const move = (event: PointerEvent) => {
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, inStage(event));
    const { point, apart } = between();
    const [x, y] = [point.x - from.point.x, point.y - from.point.y];
    if (way === "pinch") {
      const scale = (from.zoom.scale * apart) / from.apart;
      return show(zoomedTo(from.zoom, scale, from.point, point, bounds()));
    }
    if (way === null) {
      if (Math.hypot(x, y) < takesHold) return;
      way = wayOf(x, y);
      isStill ??= holdMoving();
    }
    lately = [...lately.filter(({ at }) => event.timeStamp - at < speedOver)];
    lately.push({ ...point, at: event.timeStamp });
    if (way === "around")
      show(keptIn({ ...from.zoom, x: from.zoom.x + x, y: from.zoom.y + y }, bounds()));
    if (way === "down") down.set(Math.max(0, from.down + y));
    if (way !== "across") return;
    const share = from.across + x / (stage.offsetWidth || 1);
    across.set(canTurn(share < 0 ? 1 : -1) ? Math.max(-1, Math.min(1, share)) : share / resists);
  };
  const speed = (axis: "x" | "y", now: number): number => {
    const [first, last] = [lately.find(({ at }) => now - at < speedOver), lately.at(-1)];
    if (!first || !last || last.at === first.at) return 0;
    return (last[axis] - first[axis]) / (last.at - first.at);
  };
  const end = (event: PointerEvent) => {
    if (!fingers.has(event.pointerId)) return;
    const { point } = between();
    const [x, y] = [point.x - from.point.x, point.y - from.point.y];
    fingers.delete(event.pointerId);
    if (fingers.size > 0) return begin(false);
    const [went, now] = [way, event.timeStamp];
    way = null;
    isStill?.();
    isStill = null;
    const isGone = event.type === "pointercancel";
    if (went === "down" && !isGone) {
      const fast = speed("y", now);
      if (fast > quick || (y > closesPast && fast > -quick)) return close();
    }
    if (down.value !== 0) down.to(0, paces.turn);
    if (went === "across" && !isGone) {
      const side = Math.sign(x);
      const fast = speed("x", now) * side;
      if (fast > quick || (Math.abs(x) > turnsPast && fast > -quick))
        return turn(side < 0 ? 1 : -1);
    }
    if (across.value !== 0) across.to(0, paces.turn);
    if (went === null && !isGone) tap(point, now);
  };
  const tap = (point: Point, at: number) => {
    const before = tapped;
    const isSecond =
      before !== null &&
      at - before.at < twice.within &&
      Math.hypot(point.x - before.x, point.y - before.y) < twice.near;
    tapped = isSecond ? null : { ...point, at };
    if (!isSecond) return;
    glide(zoom.scale > 1 ? unzoomed : zoomedTo(zoom, twice.enlarges, point, point, bounds()));
  };

  const roll = (event: WheelEvent) => {
    event.preventDefault();
    const { deltaX, deltaY, ctrlKey, timeStamp } = event;
    if (ctrlKey) {
      const point = inStage(event);
      const scale = zoom.scale * Math.exp(-deltaY / wheel.enlarges);
      return show(zoomedTo(zoom, scale, point, point, bounds()));
    }
    if (zoom.scale > 1)
      return show(keptIn({ ...zoom, x: zoom.x - deltaX, y: zoom.y - deltaY }, bounds()));
    if (timeStamp - rolled.at > wheel.pause) rolled = { by: 0, at: timeStamp, hasTurned: false };
    rolled = { ...rolled, by: rolled.by + deltaX, at: timeStamp };
    if (rolled.hasTurned || Math.abs(rolled.by) < wheel.turns || across.value !== 0) return;
    rolled.hasTurned = true;
    turn(rolled.by > 0 ? 1 : -1);
  };
  let pinched = unzoomed;
  const pinch = (event: Event) => {
    event.preventDefault();
    if (fingers.size > 0) return;
    const { scale, clientX, clientY } = event as unknown as {
      scale: number;
      clientX: number;
      clientY: number;
    };
    if (event.type === "gesturestart") pinched = zoom;
    const point = inStage({ clientX, clientY });
    show(zoomedTo(zoom, pinched.scale * scale, point, point, bounds()));
  };

  const listened: [string, (event: never) => void][] = [
    ["pointerdown", press],
    ["pointermove", move],
    ["pointerup", end],
    ["pointercancel", end],
    ["wheel", roll],
    ["gesturestart", pinch],
    ["gesturechange", pinch],
  ];
  for (const [name, listener] of listened) {
    stage.addEventListener(name, listener as EventListener, { passive: false });
  }
  return {
    turn: (by) => {
      if (across.value === 0 && fingers.size === 0) turn(by);
    },
    stop: () => {
      gliding?.();
      isStill?.();
      for (const [name, listener] of listened) {
        stage.removeEventListener(name, listener as EventListener);
      }
    },
  };
}
