import { curveAt } from "../design/curve";
import { Motion } from "../design/motion";
import { type MovedLook, type Track, track } from "../design/moved-look";
import { movesAreInstant } from "../design/reduced-motion";
import { type Pace, paces } from "../design/tokens";
import type { MarkAndName, PageParts, RowParts } from "./parts";

/** One page coming over another, or going off it again: `motion` is 1 when the page above covers
 *  the one below, and 0 when it's gone. */
export type Stage = {
  motion: Motion;
  /** How the page above comes and goes. */
  coming: Pace;
  going: Pace;
  /** Leaves both pages as they are at rest. */
  finish: () => void;
};

/** What a move is made of: the pages `below` and `above`, the row on the one below that leads to
 *  the one above, and the view that covers both while they move. */
export type Setting = {
  below: PageParts;
  above: PageParts;
  row: RowParts | null;
  cover: HTMLElement;
  edgeColour: string;
  /** The page above is on its way off. */
  up: boolean;
  /** The page above is more than one page away. */
  far: boolean;
};

const { open, back, link, fade } = paces;

/** Sets a page growing out of its row on the page below, or shrinking back into it: the item's mark
 *  and name glide and grow into the title, what's around the row is pushed off the screen, and the
 *  rest of the page fades in. A row that's out of sight, or none, leaves a page that only fades. */
export function openingStage(setting: Setting): Stage {
  const { below, above, row, cover, edgeColour, up, far } = setting;
  const { page, moved } = above;
  const motion = new Motion(up ? 1 : 0);
  if (!page || !moved || movesAreInstant()) return instantStage(motion);
  const screen = cover.getBoundingClientRect();
  const place = row?.row && inSight(boxIn(screen, row.row), below, screen);
  if (!row?.row || !place || !below.page) {
    return stageOf(motion, fade, fade, [motion.bind(page, { opacity: track(0, 1) })]);
  }

  const times = up ? whenGoing : whenComing;
  const glide = far ? null : glideBetween(screen, row, above.title);
  const drop = glide?.drop ?? Math.min(120, place.top * 0.3);
  const releases = [motion.bind(moved, { translateY: track(drop, 0) })];
  const fades = [...above.fading];
  if (glide) {
    releases.push(motion.bind(glide.title, glide.titleLook));
    if (glide.mark) releases.push(motion.bind(glide.mark, glide.markLook));
  } else {
    fades.push(...[above.title.mark, above.title.name].filter((part) => part !== null));
  }
  for (const part of fades) releases.push(motion.bind(part, { opacity: times.pageShows }));

  const upper = windowWithEdge(cover, { top: 0, height: place.top }, edgeColour);
  const lower = windowWithEdge(
    cover,
    { top: place.bottom, height: screen.height - place.bottom },
    edgeColour,
  );
  copyInto(upper.window, below, { top: 0, height: screen.height });
  copyInto(lower.window, below, { top: -place.bottom, height: screen.height });
  upper.edge.style.bottom = "0";
  lower.edge.style.top = "0";
  releases.push(
    motion.bind(upper.window, { translateY: track(0, -place.top - 2) }),
    motion.bind(lower.window, { translateY: track(0, screen.height - place.bottom + 2) }),
  );

  const middle = windowWithEdge(cover, { top: place.top, height: place.bottom - place.top });
  const rowBox = boxIn(screen, row.row);
  const copied = copyOf(row.row, glide ? [row.name, row.mark] : []);
  lay(copied, { ...rowBox, top: rowBox.top - place.top });
  middle.window.append(copied);
  releases.push(motion.bind(middle.window, { opacity: times.rowShows }));

  if (glide && row.name) {
    const name = copyOf(row.name, []);
    lay(name, boxIn(screen, row.name));
    name.style.transformOrigin = "0 0";
    cover.append(name);
    releases.push(motion.bind(name, glide.nameLook));
  }
  releases.push(() => cover.replaceChildren());
  return stageOf(motion, open, back, releases);
}

/** Sets a page sliding over the one with the link to it from the right, while that one moves a
 *  little to the left, or sliding off it again. */
export function linkStage({ below, above, cover, edgeColour, up }: Setting): Stage {
  const motion = new Motion(up ? 1 : 0);
  const { page } = above;
  if (!page || !below.page || movesAreInstant()) return instantStage(motion);
  const { width } = cover.getBoundingClientRect();
  page.style.boxShadow = `-1px 0 0 ${edgeColour}`;
  return stageOf(motion, link, link, [
    motion.bind(page, { translateX: track(width + 1, 0) }),
    motion.bind(below.page, { translateX: track(0, -width * 0.24) }),
    () => {
      page.style.boxShadow = "";
    },
  ]);
}

function instantStage(motion: Motion): Stage {
  return stageOf(motion, fade, fade, []);
}

function stageOf(motion: Motion, coming: Pace, going: Pace, releases: (() => void)[]): Stage {
  const finish = () => {
    motion.set(motion.value);
    for (const release of releases.splice(0)) release();
  };
  return { motion, coming, going, finish };
}

const whenComing = {
  rowShows: atTimes(open, [0, 110], [1, 0]),
  pageShows: atTimes(open, [80, 320], [0, 1]),
};
const whenGoing = {
  rowShows: backwards(atTimes(back, [200, 340], [0, 1])),
  pageShows: backwards(atTimes(back, [0, 130], [1, 0])),
};

function atTimes(pace: Pace, times: [number, number], is: [number, number]): Track {
  const [from, to] = times.map((time) => curveAt(pace.curve, time / pace.duration));
  return { at: [from ?? 0, to ?? 1], is };
}

function backwards({ at, is }: Track): Track {
  return { at: at.map((place) => 1 - place).reverse(), is: [...is].reverse() };
}

type Glide = {
  title: HTMLElement;
  mark: HTMLElement | null;
  drop: number;
  titleLook: MovedLook;
  markLook: MovedLook;
  nameLook: MovedLook;
};

function glideBetween(screen: DOMRect, row: RowParts, title: MarkAndName): Glide | null {
  if (!row.name || !title.name) return null;
  const from = wordsIn(row.name);
  const to = wordsIn(title.name);
  if (!sameLines(from, to)) return null;
  const small = boxIn(screen, row.name);
  const large = boxIn(screen, title.name);
  const scale = from.size / to.size;
  const centred = (from.lineHeight - to.lineHeight * scale) / 2;
  const drop = small.top + centred - large.top;
  const marks = title.mark && row.mark && markLook(screen, row.mark, title.mark, drop);
  return {
    title: title.name,
    mark: title.mark,
    drop,
    titleLook: {
      translateX: track(small.left - large.left, 0),
      scale: track(scale, 1),
      opacity: { at: [0, 0.15], is: [0, 1] },
    },
    markLook: marks ?? {},
    nameLook: {
      translateX: track(0, large.left - small.left),
      translateY: track(0, large.top - small.top - centred / scale),
      scale: track(1, 1 / scale),
      widen: { at: [0, 0.1], is: [1, (to.width * scale) / from.width] },
      opacity: { at: [0.1, 0.3], is: [1, 0] },
    },
  };
}

function markLook(screen: DOMRect, from: HTMLElement, to: HTMLElement, drop: number): MovedLook {
  const drawingIn = (mark: HTMLElement) => boxIn(screen, mark.firstElementChild ?? mark);
  const [small, large] = [drawingIn(from), drawingIn(to)];
  if (!small.width || !large.width) return {};
  const scale = small.width / large.width;
  const room = boxIn(screen, to);
  const line = (at: "left" | "top") => room[at] + (large[at] - room[at]) * scale;
  return {
    translateX: track(small.left - line("left"), 0),
    translateY: track(small.top - line("top") - drop, 0),
    scale: track(scale, 1),
  };
}

type WordsShape = { size: number; lineHeight: number; width: number; lines: number[] };

function wordsIn(name: HTMLElement): WordsShape {
  const words = name.firstElementChild ?? name;
  const style = getComputedStyle(words);
  const range = document.createRange();
  range.selectNodeContents(words);
  const lines = new Map<number, number>();
  for (const { top, width } of range.getClientRects()) {
    const line = Math.round(top);
    lines.set(line, (lines.get(line) ?? 0) + width);
  }
  return {
    size: Number.parseFloat(style.fontSize),
    lineHeight: Number.parseFloat(style.lineHeight),
    width: Math.max(1, ...lines.values()),
    lines: [...lines.values()],
  };
}

function sameLines(from: WordsShape, to: WordsShape): boolean {
  return (
    from.lines.length === to.lines.length &&
    from.lines.every((width, index) => {
      const share = width / from.size / ((to.lines[index] ?? 1) / to.size);
      return share > 0.85 && share < 1.1;
    })
  );
}

type Box = { top: number; left: number; width: number; height: number };

function boxIn(screen: DOMRect, element: Element): Box {
  const { top, left, width, height } = element.getBoundingClientRect();
  return { top: top - screen.top, left: left - screen.left, width, height };
}

function inSight(
  row: Box,
  page: PageParts,
  screen: DOMRect,
): { top: number; bottom: number } | null {
  const bar = page.scroll && page.scroll.scrollTop > 0 ? barOver(page, screen) : 0;
  const top = Math.max(row.top, bar);
  const bottom = Math.min(row.top + row.height, screen.height);
  return bottom - top < 30 ? null : { top, bottom };
}

function barOver(page: PageParts, screen: DOMRect): number {
  if (!page.bar) return 0;
  const { top, height } = boxIn(screen, page.bar);
  return top + height;
}

function windowWithEdge(
  cover: HTMLElement,
  { top, height }: { top: number; height: number },
  edgeColour?: string,
): { window: HTMLElement; edge: HTMLElement } {
  const window = document.createElement("div");
  lay(window, { top, left: 0, width: cover.offsetWidth, height: Math.max(0, height) });
  window.style.overflow = "clip";
  const edge = document.createElement("div");
  edge.style.cssText = "position: absolute; left: 0; right: 0; height: 1px; z-index: 1";
  if (edgeColour) {
    edge.style.background = edgeColour;
    window.append(edge);
  }
  cover.append(window);
  return { window, edge };
}

function lay(element: HTMLElement, { top, left, width, height }: Box) {
  Object.assign(element.style, {
    position: "absolute",
    margin: "0",
    top: `${top}px`,
    left: `${left}px`,
    width: `${width}px`,
    height: `${height}px`,
  });
}

function copyInto(
  window: HTMLElement,
  { page, scroll }: PageParts,
  { top, height }: { top: number; height: number },
) {
  if (!page) return;
  const copy = copyOf(page, []);
  lay(copy, { top, left: 0, width: page.offsetWidth, height });
  copy.style.visibility = "visible";
  window.append(copy);
  if (!scroll) return;
  const scrolled = pathTo(page, scroll).reduce<Element | undefined>(
    (at, index) => at?.children[index],
    copy,
  );
  if (scrolled) scrolled.scrollTop = scroll.scrollTop;
}

function copyOf(element: HTMLElement, without: (HTMLElement | null)[]): HTMLElement {
  const copy = element.cloneNode(true) as HTMLElement;
  const paints = copy.querySelectorAll("canvas");
  element.querySelectorAll("canvas").forEach((from, index) => {
    if (from.width && from.height) paints[index]?.getContext("2d")?.drawImage(from, 0, 0);
  });
  for (const part of without) {
    if (!part) continue;
    const found = pathTo(element, part).reduce<Element | undefined>(
      (at, index) => at?.children[index],
      copy,
    );
    if (found instanceof HTMLElement) found.style.visibility = "hidden";
  }
  return copy;
}

function pathTo(from: Element, to: Element): number[] {
  const path: number[] = [];
  for (let at = to; at !== from && at.parentElement; at = at.parentElement) {
    path.unshift([...at.parentElement.children].indexOf(at));
  }
  return path;
}
