import { curveAt } from "../design/curve";
import { Motion } from "../design/motion";
import { type MovedLook, type Track, track } from "../design/moved-look";
import { movesAreInstant } from "../design/reduced-motion";
import { type Pace, paces } from "../design/tokens";
import { type Box, PageCopies } from "./page-copies";
import type { MarkAndName, PageParts, RowParts } from "./parts";
import { instantStage, type Setting, type Stage, stageOf } from "./stage";
import { type WordsShape, wordsIn } from "./words-shape";

const { open, back, fade } = paces;

/** Sets a page growing out of its row on the page below, or shrinking back into it: the item's mark
 *  and name glide and grow into the title, what's around the row is pushed off the screen, and the
 *  rest of the page fades in, with a mark that the row doesn't show. A row that's out of sight, or
 *  none, leaves a page that only fades. */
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
    else if (above.title.mark) fades.push(above.title.mark);
  } else {
    fades.push(...[above.title.mark, above.title.name].filter((part) => part !== null));
  }
  for (const part of fades) releases.push(motion.bind(part, { opacity: times.pageShows }));

  const copies = new PageCopies(cover);
  const upper = copies.ofPage(below, { from: 0, to: place.top }, edgeColour);
  const lower = copies.ofPage(below, { from: place.bottom, to: screen.height }, edgeColour);
  const middle = copies.ofRow(
    row.row,
    boxIn(screen, row.row),
    { from: place.top, to: place.bottom },
    glide ? [row.name, row.mark] : [],
  );
  releases.push(
    motion.bind(upper, { translateY: track(0, -place.top - 2) }),
    motion.bind(lower, { translateY: track(0, screen.height - place.bottom + 2) }),
    motion.bind(middle, { opacity: times.rowShows }),
  );
  if (glide && row.name) {
    const name = copies.ofWords(row.name, boxIn(screen, row.name));
    releases.push(motion.bind(name, glide.nameLook));
  }
  releases.push(() => copies.remove());
  return stageOf(motion, open, back, releases);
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
  const mark = row.mark && title.mark;
  return {
    title: title.name,
    mark,
    drop,
    titleLook: {
      translateX: track(small.left - large.left, 0),
      scale: track(scale, 1),
      opacity: { at: [0, 0.15], is: [0, 1] },
    },
    markLook: row.mark && mark ? markLook(screen, row.mark, mark, drop) : {},
    nameLook: {
      translateX: track(small.left, large.left),
      translateY: track(small.top, large.top - centred / scale),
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

function sameLines(from: WordsShape, to: WordsShape): boolean {
  return (
    from.lines.length === to.lines.length &&
    from.lines.every((width, index) => {
      const share = width / from.size / ((to.lines[index] ?? 1) / to.size);
      return share > 0.85 && share < 1.1;
    })
  );
}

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
  return bottom - top < Math.min(leastInSight, row.height) ? null : { top, bottom };
}

const leastInSight = 30;

function barOver(page: PageParts, screen: DOMRect): number {
  if (!page.bar) return 0;
  const { top, height } = boxIn(screen, page.bar);
  return top + height;
}
