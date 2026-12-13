import type { Box } from "@foyer/shared";

/** A straight line, from its first end to its second, in points. */
export type Line = readonly [x1: number, y1: number, x2: number, y2: number];

/** Each of a set of lines drawn one after the other, with how far through the drawing it starts
 *  and ends: from 0, nothing drawn, to 1, all of them, each taking its share of their whole
 *  length. */
export function strokeSpans(
  lines: readonly Line[],
): { line: Line; length: number; from: number; to: number }[] {
  const lengths = lines.map(([x1, y1, x2, y2]) => Math.hypot(x2 - x1, y2 - y1));
  const whole = lengths.reduce((sum, length) => sum + length, 0);
  let drawn = 0;
  return lines.map((line, index) => {
    const length = lengths[index] ?? 0;
    const from = whole > 0 ? drawn / whole : 0;
    drawn += length;
    return { line, length, from, to: whole > 0 ? drawn / whole : 1 };
  });
}

/** A point a pen passes through, in points. */
export type PenPoint = readonly [x: number, y: number];

/** The lines a pen draws in one stroke through `points`, in order: a curve through each of them,
 *  turning smoothly, as few lines as keep within `within` points of it. */
export function strokeThrough(points: readonly PenPoint[], within: number): Line[] {
  const kept = fewest(curveThrough(points), within);
  return kept.slice(1).map(([x2, y2], index): Line => {
    const [x1, y1] = kept[index] ?? [x2, y2];
    return [x1, y1, x2, y2];
  });
}

const stepsBetweenPoints = 16;

function curveThrough(points: readonly PenPoint[]): PenPoint[] {
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length < 3 || first === undefined || last === undefined) return [...points];
  const padded = [first, ...points, last];
  const curve: PenPoint[] = [first];
  for (let from = 1; from < padded.length - 2; from++) {
    const [p0, p1, p2, p3] = padded.slice(from - 1, from + 3) as [
      PenPoint,
      PenPoint,
      PenPoint,
      PenPoint,
    ];
    const t1 = pull(p0, p1);
    const t2 = t1 + pull(p1, p2);
    const t3 = t2 + pull(p2, p3);
    for (let step = 1; step <= stepsBetweenPoints; step++) {
      const t = t1 + ((t2 - t1) * step) / stepsBetweenPoints;
      const a1 = along(p0, p1, 0, t1, t);
      const a2 = along(p1, p2, t1, t2, t);
      const a3 = along(p2, p3, t2, t3, t);
      curve.push(along(along(a1, a2, 0, t2, t), along(a2, a3, t1, t3, t), t1, t2, t));
    }
  }
  return curve;
}

function pull([x1, y1]: PenPoint, [x2, y2]: PenPoint): number {
  return Math.sqrt(Math.max(Math.hypot(x2 - x1, y2 - y1), 1e-6));
}

function along([x1, y1]: PenPoint, [x2, y2]: PenPoint, from: number, to: number, at: number) {
  const share = to - from > 1e-9 ? (at - from) / (to - from) : 0;
  return [x1 + (x2 - x1) * share, y1 + (y2 - y1) * share] as const;
}

function fewest(points: readonly PenPoint[], within: number): PenPoint[] {
  const first = points[0];
  const last = points[points.length - 1];
  if (points.length < 3 || first === undefined || last === undefined) return [...points];
  let farthest = 0;
  let distance = 0;
  points.forEach((point, index) => {
    const away = awayFrom(point, first, last);
    if (index > 0 && index < points.length - 1 && away > distance) {
      farthest = index;
      distance = away;
    }
  });
  if (distance <= within) return [first, last];
  return [
    ...fewest(points.slice(0, farthest + 1), within).slice(0, -1),
    ...fewest(points.slice(farthest), within),
  ];
}

function awayFrom([x, y]: PenPoint, [x1, y1]: PenPoint, [x2, y2]: PenPoint): number {
  const length = Math.hypot(x2 - x1, y2 - y1);
  if (length === 0) return Math.hypot(x - x1, y - y1);
  return Math.abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / length;
}

/** A line drawn as part of a picture, fading out to nothing over its first `fadeStart` and its
 *  last `fadeEnd` points, which are 0 where it doesn't. */
export type Stroke = { line: Line; fadeStart: number; fadeEnd: number };

/** Pencil shading hatched across a box `width` by `height` points: strokes leaning up to the right
 *  about `apart` points from each other, uneven as by hand, the same for the same `seed`, and
 *  fading out short of `clear`, such as around words, without moving the others. */
export function hatching(
  width: number,
  height: number,
  apart: number,
  seed: string,
  clear?: Box,
): Stroke[] {
  if (width <= 0 || height <= 0 || apart <= 0) return [];
  const next = unevenFrom(seed);
  const [across, down] = [Math.sin(hatchSlant), Math.cos(hatchSlant)];
  const reach = width * across + height * down;
  const fade = apart * hatchFade;
  const strokes: Stroke[] = [];
  for (let at = apart * next(); at < reach; at += apart * (1 + hatchSpacing * (2 * next() - 1))) {
    const slant = hatchSlant + hatchTilt * (2 * next() - 1);
    const [dx, dy] = [Math.cos(slant), -Math.sin(slant)];
    const [x, y] = [at * across, at * down];
    const crossed = crossing([x, y], [dx, dy], width, height);
    if (crossed === null) continue;
    const from = crossed[0] + apart * hatchRagged * next();
    const to = crossed[1] - apart * hatchRagged * next();
    const [before, after] = [apart * hatchRagged * next(), apart * hatchRagged * next()];
    const kept = clear
      ? crossing([x - clear.x, y - clear.y], [dx, dy], clear.width, clear.height)
      : null;
    const pieces =
      kept === null || kept[1] <= from || kept[0] >= to
        ? [{ start: from, end: to, fadeStart: 0, fadeEnd: 0 }]
        : [
            { start: from, end: kept[0] - before, fadeStart: 0, fadeEnd: fade },
            { start: kept[1] + after, end: to, fadeStart: fade, fadeEnd: 0 },
          ];
    for (const { start, end, fadeStart, fadeEnd } of pieces) {
      const length = end - start;
      if (length < apart) continue;
      strokes.push({
        line: [x + dx * start, y + dy * start, x + dx * end, y + dy * end],
        fadeStart: Math.min(fadeStart, length),
        fadeEnd: Math.min(fadeEnd, length),
      });
    }
  }
  return strokes;
}

const hatchSlant = (50 * Math.PI) / 180;
const hatchTilt = (1.2 * Math.PI) / 180;
const hatchSpacing = 0.18;
const hatchRagged = 0.4;
const hatchFade = 3;

function crossing(
  [x, y]: PenPoint,
  [dx, dy]: PenPoint,
  width: number,
  height: number,
): [number, number] | null {
  let [from, to] = [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
  for (const [start, step, size] of [
    [x, dx, width],
    [y, dy, height],
  ] as const) {
    if (Math.abs(step) < 1e-9) {
      if (start < 0 || start > size) return null;
      continue;
    }
    const [a, b] = [-start / step, (size - start) / step];
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return to > from ? [from, to] : null;
}

function unevenFrom(seed: string): () => number {
  let state = 2166136261;
  for (let index = 0; index < seed.length; index++) {
    state = Math.imul(state ^ seed.charCodeAt(index), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
