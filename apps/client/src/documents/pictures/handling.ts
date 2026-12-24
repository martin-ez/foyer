import type { Motion } from "../design/motion";
import { Motion as Move } from "../design/motion";
import { track } from "../design/moved-look";
import { holdMoving } from "../design/stillness";
import { paces } from "../design/tokens";
import { leftEdge } from "../design/turning";
import { followTogether } from "./fingers-together";
import {
  type Bounds,
  keptIn,
  type Place,
  type Point,
  unzoomed,
  type Zoom,
  zoomedTo,
} from "./zoom";

/** An opened picture and what's around it, for fingers to move. */
export type Handled = {
  /** What takes the fingers, as large as the room there is for the picture. */
  stage: HTMLElement;
  /** Which of the pictures is in the middle, by its place among them, partway between two while they
   *  move to the side. */
  across: Motion;
  /** The place among them of the one that's opened. */
  index: () => number;
  /** Moves them down, in points. */
  down: Motion;
  /** The picture that enlarges, and what its zoom stays within. */
  picture: () => HTMLElement | null;
  bounds: () => Bounds;
  canTurn: (by: 1 | -1) => boolean;
  /** Told once another picture takes the place of this one. */
  turned: (by: 1 | -1) => void;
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
  let rests = across.value;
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
  const turned = (by: 1 | -1) => {
    turning = null;
    rests += by;
    handled.turned(by);
  };
  const turn = (by: 1 | -1) => {
    if (!canTurn(by)) return across.to(rests, paces.turn);
    show(unzoomed);
    turning = by;
    across.to(rests + by, paces.turn, () => turned(by));
  };
  const caught = () => {
    down.set(down.value);
    across.set(across.value);
    if (turning !== null) turned(turning);
    else rests = handled.index();
    return across.value;
  };
  const inStage = ({ clientX, clientY }: Place): Point => {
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
    across.to(rests, paces.turn);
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
  const enlarge = () => {
    const { point, apart } = between();
    const scale = (from.zoom.scale * apart) / from.apart;
    show(zoomedTo(from.zoom, scale, from.point, point, bounds()));
  };
  const together = (places: Place[]) => {
    if (way !== "pinch") return;
    const left = places.map(inStage);
    const awayFrom = (one: Point) => (at: Point) => Math.hypot(at.x - one.x, at.y - one.y);
    for (const [id, was] of fingers) {
      const away = left.map(awayFrom(was));
      const [now] = left.splice(away.indexOf(Math.min(...away)), 1);
      if (now) fingers.set(id, now);
    }
    enlarge();
  };
  const move = (event: PointerEvent) => {
    if (!fingers.has(event.pointerId)) return;
    fingers.set(event.pointerId, inStage(event));
    if (way === "pinch") return enlarge();
    const { point } = between();
    const [x, y] = [point.x - from.point.x, point.y - from.point.y];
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
    const share = from.across - rests - x / (stage.offsetWidth || 1);
    const kept = Math.max(-1, Math.min(1, share));
    across.set(rests + (canTurn(share > 0 ? 1 : -1) ? kept : share / resists));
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
    if (across.value !== rests) across.to(rests, paces.turn);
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

  const isAtRest = () => {
    if (turning === null) rests = handled.index();
    return across.value === rests;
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
    if (rolled.hasTurned || Math.abs(rolled.by) < wheel.turns || !isAtRest()) return;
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
  const stopTogether = followTogether(stage, together);
  return {
    turn: (by) => {
      if (fingers.size === 0 && isAtRest()) turn(by);
    },
    stop: () => {
      gliding?.();
      isStill?.();
      stopTogether();
      for (const [name, listener] of listened) {
        stage.removeEventListener(name, listener as EventListener);
      }
    },
  };
}
