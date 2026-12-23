import { curveAt } from "../design/curve";
import { Motion } from "../design/motion";
import { type MovedLook, trackThrough } from "../design/moved-look";
import { besideMoves, curves, type Pace, type Part } from "../design/tokens";
import type { ColumnBox } from "./columns";
import { type PageParts, rowOf } from "./parts";
import { piecesIn } from "./pieces";

/** What happens to a column: it stays, comes out of a row or in by a link, comes back from a block,
 *  closes, or folds into a block. */
export type Change = "stays" | "arrives" | "unfolds" | "leaves" | "folds";

/** A column in a move: where it `was` before, and where it is `now`, where it's in sight at all, and
 *  whether a link opened it. */
export type MovingColumn = {
  parts: PageParts;
  change: Change;
  was: ColumnBox | null;
  now: ColumnBox | null;
  isLinked: boolean;
};

/** Where a page came out of the page `on`, as tall as its row there, with a copy of the colour that
 *  joined the two, for it to run back once the page closes. */
export type LeftRow = { on: PageParts; band: Band; copy: HTMLElement | null };

/** A stretch of a column, from how far down it starts to how far down it ends. */
export type Band = { top: number; bottom: number };

/** What a move between columns is made of: the columns there were and are, in the order of the way
 *  there, how tall they are, and how far from a column's edge its words start, by its width. */
export type BesideSetting = {
  columns: readonly MovingColumn[];
  leftRows: readonly LeftRow[];
  height: number;
  grow: (size: number) => number;
  aroundWords: (width: number) => number;
};

/** A move between columns: `motion` takes it at `pace` from 0, where everything stands where it did,
 *  to 1, where it stands now. */
export type BesideStage = { motion: Motion; pace: Pace; finish: () => void };

type Moment = (time: number) => number;

type Edges = { left: Moment; right: Moment };

type Moments = Partial<Record<keyof MovedLook, Moment>>;

const { opening, closing, replacing, arriving, leaving, each, steps } = besideMoves;

/** Sets a document opening beside another, closing there, or taking the place of one. The colour
 *  runs along its row and over the gap, the column comes out of the row's end as tall as the row,
 *  and then its words come in, while the other columns make room. Closing goes back the same way,
 *  and in a column that's already open only the words change. What a link opens comes from the right
 *  instead. */
export function besideStage(setting: BesideSetting): BesideStage {
  const { columns, leftRows, height, grow, aroundWords } = setting;
  const arrived = columns.findLast(({ change }) => change === "arrives");
  const replaced = arrived && columns.find(({ change, was }) => change === "leaves" && was);
  const times = arrived ? (replaced ? replacing : opening) : closing;
  const motion = new Motion(0);
  const releases: (() => void)[] = [];
  const room = partly(times.room);
  const through = (at: Moment) =>
    trackThrough((value) => at(value * times.lasts), Math.ceil(times.lasts / frame));
  const move = (element: HTMLElement | null | undefined, look: Moments) => {
    if (!element) return;
    const tracks = Object.entries(look).map(([name, at]) => [name, through(at)]);
    releases.push(motion.bind(element, Object.fromEntries(tracks)));
  };
  const lay = (element: Element | null | undefined, style: Record<string, string>) => {
    if (!(element instanceof HTMLElement)) return;
    const before = Object.keys(style).map((name) => [name, element.style.getPropertyValue(name)]);
    for (const [name, value] of Object.entries(style)) element.style.setProperty(name, value);
    releases.push(() => {
      for (const [name = "", value = ""] of before) element.style.setProperty(name, value);
    });
  };
  /** Makes pieces of paper start `start` further than they lie, and be `length` long. */
  const stretch = (element: HTMLElement | null, start: Moment, length: Moment) => {
    const pieces = piecesIn(element);
    if (!pieces) return;
    const around = pieces.width - pieces.between;
    move(pieces.start, { translateX: start });
    move(pieces.middle, {
      translateX: start,
      widen: (time) => Math.max(0, length(time) - around) / pieces.between,
    });
    return pieces;
  };

  const shown = columns.filter(({ now }) => now !== null);
  const edges = edgesOf(shown, arrived, replaced, room);
  const wordsFrom = ({ left, width }: ColumnBox) => left + aroundWords(width);

  shown.forEach(moveShown);

  columns.forEach((column, index) => {
    const { parts, was, now, change, isLinked } = column;
    if (now || !was) return;
    if (change === "folds" || (arrived && column !== replaced)) {
      move(parts.page, { opacity: reversed(partly(closing.words)) });
    } else if (arrived) {
      move(parts.sheet, { opacity: () => 0 });
      move(parts.joined, { opacity: () => 0 });
      move(parts.inside, { opacity: reversed(partly(replacing.gone)) });
    } else if (isLinked) {
      const goes = partly(leaving);
      move(parts.page, {
        translateX: (time) => grow(besideMoves.linkFrom) * goes(time),
        opacity: reversed(goes),
      });
    } else {
      const fades = reversed(partly(closing.words));
      const band = leftRows.find(({ on }) => on === columns[index - 1]?.parts)?.band;
      const box = { now: was, left: () => was.left, right: () => was.left + was.width };
      growOutOf(parts, band ?? middleOf(height), box, reversed(partly(closing.column)));
      move(parts.joined, { opacity: fades });
      move(parts.inside, { opacity: fades });
    }
  });

  for (const { on, copy } of leftRows) {
    const { was, now } = columns.find(({ parts }) => parts === on) ?? {};
    if (!was || !now || !copy || !on.page) continue;
    on.page.insertBefore(copy, on.inside);
    releases.push(() => copy.remove());
    const shift = wordsFrom(now) - wordsFrom(was);
    const begins: Moment = (time) => was.left - now.left + shift * room(time);
    const back = reversed(partly(arrived ? replacing.gone : closing.row));
    const whole = copy.offsetWidth;
    const pieces = stretch(copy, begins, (time) => whole * back(time));
    move(pieces?.end, { translateX: begins, opacity: (time) => (back(time) < 1 ? 0 : 1) });
    move(copy, { opacity: (time) => (back(time) > 0 ? 1 : 0) });
  }

  /** Moves one of the columns that show once it's over, with the row of it that's open. */
  function moveShown(column: MovingColumn, index: number) {
    const { parts, was, now, change, isLinked } = column;
    const { left, right } = edges.get(column) ?? {};
    if (!now || !left || !right) return;
    if (change === "arrives" && !replaced) {
      if (isLinked) {
        const comes = partly(arriving);
        const from = grow(besideMoves.linkFrom);
        return move(parts.page, {
          translateX: (time) => from * (1 - comes(time)),
          opacity: comes,
        });
      }
      const from = shown[index - 1]?.parts;
      const band = (from && bandOn(from)) ?? middleOf(height);
      growOutOf(parts, band, { now, left, right }, partly(opening.column));
      const { after, pace } = opening.column;
      const grownAt = after + pace.duration * mostlyGrown;
      return wordsCome(parts, opening.words, Math.max(grownAt, opening.words.after));
    }
    const width: Moment = (time) => right(time) - left(time);
    const aside: Moment = (time) => left(time) - now.left;
    const sheet = stretch(parts.sheet, aside, width);
    move(sheet?.end, { translateX: (time) => aside(time) + width(time) - now.width });
    if (change === "arrives") return wordsCome(parts, replacing.words);
    const by = was ? wordsFrom(was) - was.left - (wordsFrom(now) - now.left) : 0;
    const start: Moment = (time) => by * (1 - room(time));
    const comes = change === "unfolds" ? partly({ ...times.room, after: unfoldsAfter }) : null;
    resize(parts, { was: was?.width ?? 0, now: now.width }, { aside, width, start, comes });
    const opened = shown[index + 1];
    const joined = joinOf(parts);
    if (!opened || !joined) return;
    if (comes) return move(joined, { opacity: comes });
    const runs = opened.change === "arrives" ? partly(times.row) : () => 1;
    const from = joined.offsetLeft;
    const over = from + joined.offsetWidth - now.width;
    const begins: Moment = (time) => aside(time) + start(time);
    const whole: Moment = (time) => right(time) - now.left + over - from - begins(time);
    const row = stretch(joined, begins, (time) => whole(time) * runs(time));
    move(row?.end, {
      translateX: (time) => begins(time) + whole(time) - joined.offsetWidth,
      opacity: (time) => (runs(time) < 1 ? 0 : 1),
    });
  }

  /** Makes a column grow out of the end of a row, as `grown` goes from 0 to 1. */
  function growOutOf(
    parts: PageParts,
    { top, bottom }: Band,
    { now, left, right }: Edges & { now: ColumnBox },
    grown: Moment,
  ) {
    move(parts.sheet, {
      translateX: (time) => left(time) - now.left,
      translateY: (time) => top * (1 - grown(time)),
      widen: (time) => (Math.max(0, right(time) - left(time)) * grown(time)) / now.width,
      heighten: (time) => between(bottom - top, height, grown(time)) / height,
    });
  }

  /** Shows what's on a column as wide as the column is at every moment, without laying it out again
   *  on the way: its paint takes the column's width, and its words go to their new place. */
  function resize(
    parts: PageParts,
    { was, now }: { was: number; now: number },
    at: { aside: Moment; width: Moment; start: Moment; comes: Moment | null },
  ) {
    const { aside, width, start, comes } = at;
    const over = Math.max(0, was - now);
    const widest = now + over;
    const round = `${grow(corner)}px`;
    lay(parts.inside, { right: `${hair - over}px` });
    lay(parts.moved, {
      right: `${over}px`,
      "clip-path": `inset(0 ${-over}px 0 0 round ${round} 0 0 ${round})`,
    });
    lay(parts.scroll, { right: `${-over}px` });
    lay(parts.scroll?.firstElementChild, { "padding-right": `${over}px` });
    move(parts.inside, {
      translateX: (time) => aside(time) + width(time) - widest,
      ...(comes ? { opacity: comes } : {}),
    });
    move(parts.moved, { translateX: (time) => widest - width(time) });
    move(parts.words, { translateX: start });
    const lines = 2 * hair;
    move(parts.paint, { widen: (time) => (width(time) - lines) / (widest - lines) });
    move(parts.behindBar, { widen: (time) => (width(time) - lines) / (now - lines) });
    move(parts.barEnd, { translateX: (time) => width(time) - now });
  }

  /** Brings the words in step by step, and at `restAt` what's around them. */
  function wordsCome(parts: PageParts, from: Part, restAt = from.after) {
    const { words, fading } = parts;
    const first = partly({ ...from, after: restAt });
    for (const part of fading) if (!words?.contains(part)) move(part, { opacity: first });
    for (const { element, step } of words ? stepsIn(words, height) : []) {
      const comes = partly({ ...from, after: from.after + step * each });
      move(element, {
        translateX: (time) => -grow(besideMoves.wordsFrom) * (1 - comes(time)),
        opacity: comes,
      });
    }
  }

  return {
    motion,
    pace: { duration: times.lasts, curve: curves.even },
    finish: () => {
      motion.set(1);
      for (const release of releases.splice(0)) release();
    },
  };
}

const frame = 1000 / 60;
const unfoldsAfter = 60;
const corner = 19;
const hair = 1;
const mostlyGrown = 0.6;
const leastBand = 24;
const mostBand = 48;

function edgesOf(
  shown: readonly MovingColumn[],
  arrived: MovingColumn | undefined,
  replaced: MovingColumn | undefined,
  room: Moment,
): ReadonlyMap<MovingColumn, Edges> {
  const edges = new Map<MovingColumn, Edges>();
  for (const column of shown) {
    const { now } = column;
    const was = column === arrived ? replaced?.was : column.was;
    if (!now || !was) continue;
    edges.set(column, {
      left: (time) => between(was.left, now.left, room(time)),
      right: (time) => between(was.left + was.width, now.left + now.width, room(time)),
    });
  }
  shown.forEach((column, index) => {
    const { now } = column;
    if (!now || edges.has(column)) return;
    const right = now.left + now.width;
    const beside = shown[column === arrived ? index - 1 : index + 1];
    const follows = beside && edges.get(beside);
    if (!follows || !beside.now) {
      edges.set(column, { left: () => now.left, right: () => right });
    } else if (column === arrived) {
      const gap = now.left - beside.now.left - beside.now.width;
      edges.set(column, { left: (time) => follows.right(time) + gap, right: () => right });
    } else {
      const gap = beside.now.left - right;
      edges.set(column, {
        left: () => now.left,
        right: (time) => Math.max(now.left, follows.left(time) - gap),
      });
    }
  });
  return edges;
}

/** The colour that joins a row of a page to the column beside, where it's in sight. */
export function joinOf({ joined }: PageParts): HTMLElement | null {
  return joined && joined.offsetHeight > 0 ? joined : null;
}

/** Where the page that's open beside a page comes out of it: as tall as the colour that joins the
 *  two, or else as its row. It's null when that's out of sight. */
export function bandOn(parts: PageParts): Band | null {
  const joined = joinOf(parts);
  if (joined) return atLeast(joined.offsetTop, joined.offsetHeight);
  const opened = parts.opened.get();
  const row = opened && opened.way !== "link" && rowOf(parts, opened.id, opened.row)?.opens;
  if (!row || !parts.page) return null;
  const [page, box] = [parts.page.getBoundingClientRect(), row.getBoundingClientRect()];
  const top = Math.max(0, box.top - page.top);
  const bottom = Math.min(page.height, box.bottom - page.top);
  return bottom > top ? atLeast(top, bottom - top) : null;
}

function atLeast(top: number, tall: number): Band {
  return { top, bottom: top + Math.max(leastBand, tall) };
}

function middleOf(height: number): Band {
  return { top: (height - mostBand) / 2, bottom: (height + mostBand) / 2 };
}

const tallestStep = 120;

type WordsStep = { element: HTMLElement; step: number };

function stepsIn(words: HTMLElement, height: number): WordsStep[] {
  const { top } = words.getBoundingClientRect();
  const found: WordsStep[] = [];
  let step = -1;
  let last = Number.NEGATIVE_INFINITY;
  const look = (within: Element) => {
    for (const element of within.children) {
      if (!(element instanceof HTMLElement)) continue;
      const box = element.getBoundingClientRect();
      if (box.height === 0 || box.top - top > height) continue;
      if (box.height > tallestStep && element.childElementCount > 0) {
        look(element);
        continue;
      }
      if (box.top > last) step += 1;
      last = Math.max(last, box.top);
      found.push({ element, step: Math.min(step, steps) });
    }
  };
  look(words);
  return found;
}

function partly({ after, pace }: Part): Moment {
  return (time) => {
    const share = (time - after) / pace.duration;
    return share <= 0 ? 0 : share >= 1 ? 1 : curveAt(pace.curve, share);
  };
}

function reversed(moment: Moment): Moment {
  return (time) => 1 - moment(time);
}

function between(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}
