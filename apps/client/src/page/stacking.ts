import type { Box } from "@foyer/shared";
import type { ReactNode } from "react";

/** Something on a page that stacks with the rest: a sticker, which is a view, or ink or text, which
 *  Skia draws. `key` names it among everything on the page, `at` is when it was placed, last moved
 *  or drawn, in milliseconds, and `bounds` gives where on the page it can show, in its points. */
export type Stackable = {
  key: string;
  id: string;
  at: number;
  sticker: boolean;
  bounds: () => Box;
};

/** How what's on a page stacks, as levels from the bottom: each sticker at a level of its own,
 *  and the ink and text drawn together at each level between them, `runs`, bottom first, each in
 *  the order it stacks. `top` is the level above everything, where something held is lifted. */
export type Stacking<Thing extends Stackable> = {
  levelOf: ReadonlyMap<string, number>;
  runs: readonly { level: number; things: readonly Thing[] }[];
  top: number;
};

/** Skia elements of a page, in its own points, drawn at `level` among the views on it that stack,
 *  such as its stickers. The web draws them from pictures while the page moves, unless they're
 *  `live`: quick enough to draw again in every frame, or changing in every frame, as while held. */
export type DrawnLayer = { level: number; drawn: ReactNode; live?: boolean };

/** Stacks what's on a page in the order it was placed, as on paper: the stickers at odd levels, one
 *  each, and the ink and text at even levels, each just above whatever placed before it lies under
 *  it, so what lies under no sticker stays at the bottom and the page needs few layers. It looks the
 *  same as giving each thing a level of its own, since things apart can't cover each other. */
export function stackOnPage<Thing extends Stackable>(things: readonly Thing[]): Stacking<Thing> {
  const levelOf = new Map<string, number>();
  const stickers: { bounds: Box; level: number }[] = [];
  const raised: { bounds: Box; level: number }[] = [];
  const runs = new Map<number, Thing[]>();
  for (const thing of inStackingOrder(things)) {
    if (thing.sticker) {
      const level = stickers.length * 2 + 1;
      levelOf.set(thing.key, level);
      stickers.push({ bounds: thing.bounds(), level });
      continue;
    }
    let level = 0;
    if (stickers.length > 0) {
      const bounds = thing.bounds();
      for (const under of stickers) {
        if (under.level + 1 > level && overlap(under.bounds, bounds)) level = under.level + 1;
      }
      for (const under of raised) {
        if (under.level > level && overlap(under.bounds, bounds)) level = under.level;
      }
      if (level > 0) raised.push({ bounds, level });
    }
    levelOf.set(thing.key, level);
    const run = runs.get(level);
    if (run) run.push(thing);
    else runs.set(level, [thing]);
  }
  return {
    levelOf,
    runs: [...runs].sort(([a], [b]) => a - b).map(([level, things]) => ({ level, things })),
    top: stickers.length * 2 + 1,
  };
}

/** Things on a page in the order they stack, bottom first: by when each was placed, last moved or
 *  drawn, with equal times settled by id. */
export function inStackingOrder<Thing extends { at: number; id: string; key?: string }>(
  things: readonly Thing[],
): Thing[] {
  return [...things].sort(
    (a, b) => a.at - b.at || compare(a.id, b.id) || compare(a.key ?? "", b.key ?? ""),
  );
}

/** A box grown by `by` points on every side. */
export function grown({ x, y, width, height }: Box, by: number): Box {
  return { x: x - by, y: y - by, width: width + by * 2, height: height + by * 2 };
}

/** The part of a box inside `bounds`, which is empty when they don't meet. */
export function cutTo(box: Box, bounds: Box): Box {
  const x = Math.max(box.x, bounds.x);
  const y = Math.max(box.y, bounds.y);
  const right = Math.min(box.x + box.width, bounds.x + bounds.width);
  const bottom = Math.min(box.y + box.height, bounds.y + bounds.height);
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) };
}

function overlap(a: Box, b: Box): boolean {
  return (
    a.width > 0 &&
    a.height > 0 &&
    b.width > 0 &&
    b.height > 0 &&
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
