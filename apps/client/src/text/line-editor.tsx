import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import {
  type ComponentRef,
  createContext,
  memo,
  type ReactNode,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type HostInstance,
  type LayoutChangeEvent,
  Platform,
  type PointerEvent,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextStyle,
  View,
} from "react-native";
import { useCarrying } from "../cards/space-tray";
import { Lifted } from "../design/menu";
import { feel, reducingMotion, useReduceMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { useLayout } from "../design/styles";
import {
  colours,
  families,
  paces,
  sizes,
  spacing,
  lines as strokes,
  travelPace,
} from "../design/tokens";
import { FieldHandwriting } from "../ink/field-handwriting";
import { type ScrollingDrag, useDragScroll } from "../shell/drag-scroll";
import { inertOnWeb } from "../shell/inert";
import { BesideWords } from "../tasks/beside-words";
import { KindMark } from "../tasks/list-row";
import { OpenBeside } from "../tasks/open-button";
import { RingTick, StrikeThrough, type TickInk, useTickInk } from "../tasks/tick-ink";
import { fieldWidth, wordsHeight } from "./field-height";
import { FocusKeptFromLift } from "./lift-focus";
import {
  type LaidOutLine,
  type LineLanding,
  type LinePoint,
  landingAmong,
  partedLines,
} from "./lifted-lines";
import { LiftedSlip, LiftedWords, wordsOf } from "./lifted-look";
import { blockKindOf } from "./line-blocks";
import { slashQuery } from "./line-choices";
import { type KeyPress, lineKeyOf } from "./line-keys";
import { useLineLift } from "./line-lift";
import type { LineLift, WindowPoint } from "./line-lifting";
import { useLineSwipe } from "./line-swipe";
import { InScreenPoints, KindsMenu, LineHandle, LineMenuOf, WordsStrip } from "./line-tools";
import type { FocusRequest, LineMenu, LineTyping } from "./line-typing";
import { isTyped, type Line, type LineKind, liftedWith, strikes, takesStyles } from "./lines";
import { listMarkers } from "./text-groups";
import { useTypingStrip } from "./typing-strip";
import { type LiveTyping, noWriters, WriterCaret, WriterMark, type Writers } from "./writer-mark";

/** What each kind of line is called, as its field is labelled for screen readers. */
export const lineKindNames: Record<LineKind, string> = {
  paragraph: "Text",
  heading1: "Heading 1",
  heading2: "Heading 2",
  heading3: "Heading 3",
  task: "Task",
  budget: "Budget item",
  bulleted: "Bulleted item",
  numbered: "Numbered item",
  note: "Note",
  event: "Event",
};

/** How a kind of line is set: its type size, line height and weight, in points, the space above
 *  it after another line and below it, how far its words sit below where its line box sets them,
 *  such as on a page's guide, and its family, weight, ink, spacing and capitals where they differ. */
export type LineLook = {
  size: number;
  lineHeight: number;
  bold: boolean;
  above: number;
  drop: number;
  below?: number;
  family?: string;
  weight?: TextStyle["fontWeight"];
  colour?: string;
  letterSpacing?: number;
  capitals?: boolean;
};

/** How a place sets its lines: each kind's look, the ink and family of their words, how far a step
 *  in goes, how wide the column before a list item's words is, a task's ring, a list's markers' ink
 *  and whether they centre over a ring, and the thread down each ring over a `threaded` kind. */
export type LineLooks = {
  of(kind: LineKind): LineLook;
  colour: string;
  family: string;
  step: number;
  marker: number;
  ring: number;
  markerColour?: string;
  centredMarkers?: boolean;
  thread?: { width: number; colour: string; threaded(kind: LineKind): boolean };
  /** The paper under the lines, which a line lays over the lines tucking under it. */
  paper?: string;
};

/** Lines going away under the line `under`, `away`, or coming out from under it, `out`, such as a
 *  heading's section folding or unfolding: those of `lines` right after it. Lines going away stay
 *  until the editor hears they've gone. Each new tuck has a new serial. */
export type LineTuck = {
  readonly under: string;
  readonly lines: ReadonlySet<string>;
  readonly way: "away" | "out";
  readonly serial: number;
};

type Part = { key: string; fresh: boolean; by: number };

type Lifting = {
  serial: number;
  lineId: string;
  first: number;
  end: number;
  lines: readonly Line[];
  laidOut: readonly LaidOutLine[];
  head: { y: number; width: number };
  from: WindowPoint;
  landing: LineLanding;
  carried: boolean;
  phase: "held" | "landing" | "settling";
};

type LaidOut = { height: number; width: number };

type Tucked = {
  serial: number;
  way: LineTuck["way"];
  by: number;
  fades: boolean;
  ended?: () => void;
};

/** The lines a place holds, each typed in its own field in the place's look, a note's or an event's
 *  title opening it, with the tools to type them, but for the lines `writers` gives to others.
 *  `scale` gives how many screen points a line's point is now, `toolScale` how many at rest. */
export function LineEditor({
  typing,
  looks,
  editable,
  scale = unscaled,
  toolScale = 1,
  doneBy = notDone,
  inkOf = ownInk,
  more = holdsNoMore,
  below = nothingBelow,
  after = nothingBelow,
  beside = nothingBeside,
  around = asItIs,
  listed = false,
  handwriting = false,
  placeholder,
  writers = noWriters,
  live = nobodyTyping,
  tuck = null,
  onTucked,
  folding = noLines,
  onFolded,
  foot,
}: {
  typing: LineTyping;
  looks: LineLooks;
  editable: boolean;
  scale?: () => number;
  toolScale?: number;
  /** Whoever ticked the task `lineId`, whose ink strikes it, or the ink striking out a budget item
   *  `lineId`, or null while it isn't done or struck out. */
  doneBy?: (lineId: string) => string | null;
  /** The ink the words of `lineId` are written in, where it isn't the looks' own, such as the
   *  Pencil's blue of what a draft adds, or null for the looks' own. */
  inkOf?: (lineId: string) => string | null;
  /** Whether opening the task `lineId` shows more than the lines here do, such as its document's
   *  text, which keeps its open button shown, rather than only near it. */
  more?: (lineId: string) => boolean;
  /** What a line shows under its words, such as a task's date. */
  below?: (line: Line) => ReactNode;
  /** What follows a line among the others, moving with it. */
  after?: (line: Line) => ReactNode;
  /** What follows a line's words on their last line, such as a heading's fold, `near` while the
   *  pointer is over the line or the caret is in it. */
  beside?: (line: Line, near: boolean) => ReactNode;
  /** What holds a line `shown`, `raised` over the lines around it while its tools are out. */
  around?: (line: Line, shown: ReactNode, raised: boolean) => ReactNode;
  /** Whether each line is an item of the list around the editor, for screen readers. */
  listed?: boolean;
  /** Whether the Pencil's handwriting on a line is typed into it, as in a field. */
  handwriting?: boolean;
  placeholder?: string;
  writers?: Writers;
  /** What someone else is typing in a line `writers` gives them, before it's saved, or null. */
  live?: (line: Line) => LiveTyping | null;
  /** Lines going under a line or coming out from under it, until `onTucked` hears they're done. */
  tuck?: LineTuck | null;
  onTucked?: (serial: number) => void;
  /** The lines folding shut, at Travel Out, as the lines after them close up, until `onFolded`
   *  hears they're shut, or with Reduce Motion on only fading. */
  folding?: ReadonlySet<string>;
  onFolded?: () => void;
  /** What follows the lines, closing up with them. */
  foot?: ReactNode;
}) {
  const { lines, caretLineId, menu, selecting } = typing;
  const [hovered, setHovered] = useState<string | null>(null);
  const phone = useLayout().device === "phone";
  const typingNow = useRef(typing);
  typingNow.current = typing;
  const scaleNow = useRef(scale);
  scaleNow.current = scale;
  const [scaled] = useState(() => () => scaleNow.current());
  const [hands] = useState(() => new Map<string, LineHands>());
  useTypingStrip(typing, editable && typing.focused && caretLineId !== null);
  const markers = markersOf(lines);
  const seen = useRef<ReadonlySet<string> | null>(null);
  const comingOut = tuck?.way === "out" ? tuck.lines : null;
  const fresh = seen.current
    ? lines.filter(({ id }) => !seen.current?.has(id) && !comingOut?.has(id))
    : [];
  const firstFresh = lines.findIndex(({ id }) => fresh.some((line) => line.id === id));
  const key = fresh.map(({ id }) => id).join(" ");
  const by = fresh.reduce((sum, { kind }) => {
    const look = looks.of(kind);
    return sum + look.lineHeight + look.above + (look.below ?? 0);
  }, 0);
  useLayoutEffect(() => {
    seen.current = new Set(lines.map(({ id }) => id));
    for (const lineId of hands.keys()) {
      if (!seen.current.has(lineId)) hands.delete(lineId);
    }
  });
  const partOf = (line: Line, index: number): Part | null => {
    if (firstFresh < 0 || index < firstFresh) return null;
    const isFresh = fresh.includes(line);
    return { key, fresh: isFresh, by: isFresh ? 0 : by };
  };
  const lifting = useLineLifting(typing, looks, scale, doneBy);
  const { lifted } = lifting;
  const fold = useFold(folding, onFolded);
  const closing = closingsOf(lines, folding, lifting.laidOut, looks);
  const tucks = tucksOf(tuck, lines, looks, lifting.laidOut, onTucked);
  const nothingTucks = tuck !== null && ![...tucks.values()].some(({ fades }) => fades);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each tuck ends once.
  useEffect(() => {
    if (tuck && nothingTucks) onTucked?.(tuck.serial);
  }, [tuck?.serial]);
  const shifts = lifted ? shiftsOf(lifted) : noShifts;
  const hidden = lifted ? lifted.lines.slice(lifted.first, lifted.end).map(({ id }) => id) : [];
  const besideOf =
    (line: Line, near: boolean) =>
    (words: TextStyle): ReactNode => {
      const named = line.text.trim() !== "" && slashQuery(line.text) === null;
      if ((line.kind === "task" || line.kind === "budget") && named && typing.opens(line.id)) {
        return (
          <OpenBeside
            text={line.text}
            look={words}
            shown={near || more(line.id)}
            onOpen={() => typing.open(line.id)}
          />
        );
      }
      const made = beside(line, near);
      return made === null || line.text === "" ? null : (
        <BesideWords text={line.text} look={words}>
          {made}
        </BesideWords>
      );
    };
  const toolsOf = (line: Line): LineTools | null => {
    const handle =
      editable &&
      !writers.byLine.has(line.id) &&
      !selecting &&
      (lifted === null || lifted.lineId === line.id) &&
      (menu?.lineId === line.id
        ? openFromHandle(menu)
        : line.id === hovered || (line.id === caretLineId && !phone));
    const lineMenu =
      lifted === null &&
      menu?.lineId === line.id &&
      !writers.byLine.has(line.id) &&
      !(menu.kind === "kinds" && menu.from === "strip")
        ? menu
        : null;
    const words = lifted === null && selecting && menu === null && line.id === caretLineId;
    return handle || lineMenu !== null || words ? { handle, menu: lineMenu, words, typing } : null;
  };
  const handsOf = (lineId: string): LineHands => {
    const kept = hands.get(lineId);
    if (kept) return kept;
    const made: LineHands = {
      lift: lifting.liftOf(lineId),
      gripTapped: lifting.gripTapped,
      onLaidOut: (laidOut) => lifting.laidOut.set(lineId, laidOut),
      onView: (view) => {
        if (view) lifting.views.set(lineId, view);
        else lifting.views.delete(lineId);
      },
      onHover: (over) => setHovered((was) => (over ? lineId : was === lineId ? null : was)),
    };
    hands.set(lineId, made);
    return made;
  };
  const closingOf = (lineId: string): MovedLook => {
    const folds = folding.has(lineId);
    if (fold.reduce) return folds ? fading : unmoved;
    return folding.size === 0 ? unmoved : closingLook(closing.by.get(lineId) ?? 0, folds);
  };
  return (
    <View>
      {lines.map((line, index) => {
        const tools = toolsOf(line);
        const writer = writers.byLine.get(line.id) ?? null;
        const typedLive = writer === null ? null : live(line);
        const shown = typedLive?.line ?? line;
        const followed = after(line);
        const request = typing.focusRequest;
        return (
          <SlotsContext
            key={line.id}
            value={{
              below: below(line),
              after: followed,
              beside: besideOf(shown, line.id === hovered || line.id === caretLineId),
            }}
          >
            {around(
              line,
              <KeptLine
                line={shown}
                liveCaret={typedLive?.caret ?? null}
                first={index === 0}
                marker={markers[index] ?? null}
                part={partOf(line, index)}
                looks={looks}
                typing={typingNow}
                editable={editable}
                writer={writer}
                writers={writer === null ? noWriters : writers}
                scale={scaled}
                done={strikes(line) ? doneBy(line.id) : null}
                wordsInk={inkOf(line.id)}
                followed={followed !== null}
                tucked={tucks.get(line.id) ?? null}
                over={tuck?.under === line.id}
                fold={fold.motion}
                closing={closingOf(line.id)}
                listed={listed}
                handwriting={handwriting}
                placeholder={index === 0 && lines.length === 1 ? placeholder : undefined}
                toolScale={toolScale}
                tools={tools}
                picked={typing.picked.has(line.id)}
                focusRequest={request?.lineId === line.id ? request : null}
                shift={shifts.get(line.id) ?? 0}
                shiftNow={lifted === null || lifted.phase === "settling"}
                hidden={hidden.includes(line.id)}
                hands={handsOf(line.id)}
              />,
              tools !== null,
            )}
          </SlotsContext>
        );
      })}
      {foot ? (
        <MovedView
          motion={fold.motion}
          look={fold.reduce || folding.size === 0 ? unmoved : closingLook(closing.total, false)}
        >
          {foot}
        </MovedView>
      ) : null}
      {lifted && !lifted.carried ? (
        <LiftedOver lifted={lifted} lifting={lifting} looks={looks} doneBy={doneBy} />
      ) : null}
    </View>
  );
}

const nobodyTyping = () => null;
function useFold(
  folding: ReadonlySet<string>,
  onFolded: (() => void) | undefined,
): { motion: Motion; reduce: boolean } {
  const [motion] = useState(() => new Motion(0));
  const reduce = useReduceMotion();
  const folded = useRef(onFolded);
  folded.current = onFolded;
  const key = [...folding].join(" ");
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new `key` is a new fold.
  useLayoutEffect(() => {
    motion.set(0);
    if (key === "") return;
    motion.to(1, reduce ? paces.dissolve : paces.travelOut, ({ finished }) => {
      if (finished) folded.current?.();
    });
  }, [key, motion]);
  return { motion, reduce };
}

function closingsOf(
  lines: readonly Line[],
  folding: ReadonlySet<string>,
  laidOut: ReadonlyMap<string, LaidOut>,
  looks: LineLooks,
): { by: ReadonlyMap<string, number>; total: number } {
  const by = new Map<string, number>();
  if (folding.size === 0) return { by, total: 0 };
  let now = 0;
  let after = 0;
  let firstLeft = true;
  lines.forEach((line, index) => {
    const above = looks.of(line.kind).above;
    const top = now + (index === 0 ? 0 : above);
    now = top + (laidOut.get(line.id)?.height ?? 0);
    if (folding.has(line.id)) {
      by.set(line.id, top - after);
      return;
    }
    const topAfter = after + (firstLeft ? 0 : above);
    firstLeft = false;
    after = topAfter + (laidOut.get(line.id)?.height ?? 0);
    by.set(line.id, top - topAfter);
  });
  return { by, total: now - after };
}

function closingLook(rise: number, folds: boolean, fades = folds): MovedLook {
  return {
    translateY: { at: [0, 1], is: [0, -rise] },
    scaleY: { at: [0, 1], is: [1, folds ? 0 : 1] },
    opacity: { at: [0, 1], is: [1, fades ? 0 : 1] },
  };
}

const unmoved = closingLook(0, false);
const fading = closingLook(0, false, true);
const noLines: ReadonlySet<string> = new Set();

const noShifts: ReadonlyMap<string, number> = new Map();
const noTucks: ReadonlyMap<string, Tucked> = new Map();

function tucksOf(
  tuck: LineTuck | null,
  lines: readonly Line[],
  looks: LineLooks,
  laidOut: ReadonlyMap<string, LaidOut>,
  onTucked: ((serial: number) => void) | undefined,
): ReadonlyMap<string, Tucked> {
  const at = tuck ? lines.findIndex(({ id }) => id === tuck.under) : -1;
  if (!tuck || at < 0) return noTucks;
  const { serial, way } = tuck;
  const tucks = new Map<string, Tucked>();
  let taken = 0;
  for (const line of lines.slice(at + 1)) {
    if (!tuck.lines.has(line.id)) break;
    const look = looks.of(line.kind);
    taken += look.above + (laidOut.get(line.id)?.height ?? look.lineHeight + (look.below ?? 0));
    tucks.set(line.id, { serial, way, by: taken, fades: true });
  }
  for (const line of lines.slice(at + 1 + tucks.size)) {
    tucks.set(line.id, { serial, way, by: taken, fades: false });
  }
  const first = tucks.get(lines[at + 1]?.id ?? "");
  if (first?.fades) first.ended = () => onTucked?.(serial);
  return tucks;
}

function markersOf(lines: readonly Line[]): (string | null)[] {
  return listMarkers(
    lines.map(({ kind, depth }) => ({
      kind: blockKindOf(kind),
      indent: depth,
      runs: [],
    })),
  );
}

function shiftsOf(lifted: Lifting): ReadonlyMap<string, number> {
  if (lifted.phase === "settling") return noShifts;
  const { shifts } = partedLines(lifted.laidOut, lifted, lifted.landing);
  return new Map(lifted.lines.map(({ id }, index) => [id, shifts[index] ?? 0]));
}

function stackedByHeight(
  lines: readonly Line[],
  placed: readonly LaidOut[],
  looks: LineLooks,
): LaidOutLine[] {
  let top = 0;
  return placed.map(({ height }, index) => {
    const line = lines[index];
    const above = index === 0 || line === undefined ? 0 : looks.of(line.kind).above;
    const laid = { top, bottom: top + above + height };
    top = laid.bottom;
    return laid;
  });
}

function homeOf(lifted: Pick<Lifting, "first" | "lines">): { to: number; depth: number } {
  return { to: lifted.first, depth: lifted.lines[lifted.first]?.depth ?? 0 };
}

type LineLifting = {
  lifted: Lifting | null;
  at: { x: Motion; y: Motion };
  laidOut: Map<string, LaidOut>;
  views: Map<string, HostInstance>;
  /** How the line `lineId` lifts. It reaches the editor only through refs, so a line can keep the
   *  first it's given. */
  liftOf(lineId: string): LineLift;
  gripTapped(): boolean;
};

function useLineLifting(
  typing: LineTyping,
  looks: LineLooks,
  scale: () => number,
  doneBy: (lineId: string) => string | null,
): LineLifting {
  const carry = useCarrying();
  const dragScroll = useDragScroll();
  const [lifted, setLifted] = useState<Lifting | null>(null);
  const live = useRef<Lifting | null>(null);
  const serial = useRef(0);
  const endedAt = useRef(0);
  const [laidOut] = useState(() => new Map<string, LaidOut>());
  const [views] = useState(() => new Map<string, HostInstance>());
  const [at] = useState(() => ({ x: new Motion(0), y: new Motion(0) }));
  const scrolling = useRef<{ drag: ScrollingDrag; lineId: string; at: WindowPoint } | null>(null);
  const latest = useRef({ typing, looks, scale, doneBy, carry, dragScroll });
  latest.current = { typing, looks, scale, doneBy, carry, dragScroll };
  useEffect(() => () => scrolling.current?.drag.end(), []);

  const show = (next: Lifting | null) => {
    live.current = next;
    setLifted(next);
  };
  const end = (was: Lifting) => {
    if (live.current?.serial !== was.serial) return;
    endedAt.current = Date.now();
    show(null);
    at.x.set(0);
    at.y.set(0);
  };
  const scrolledBy = () => scrolling.current?.drag.scrolled() ?? 0;
  const byOf = (now: Lifting, point: WindowPoint): LinePoint => {
    const points = latest.current.scale() || 1;
    const y = point.y - now.from.y + scrolledBy();
    return { x: (point.x - now.from.x) / points, y: y / points };
  };
  const cornerOf = (now: Lifting, by: LinePoint): LinePoint => ({
    x: by.x,
    y: (now.laidOut[now.first]?.top ?? 0) + by.y,
  });
  const isAway = (now: Lifting, by: LinePoint): boolean => {
    const { looks: shown } = latest.current;
    const head = now.lines[now.first];
    const top = now.laidOut[now.first]?.top ?? 0;
    const bottom = now.laidOut[now.end - 1]?.bottom ?? top;
    const last = now.laidOut.at(-1)?.bottom ?? bottom;
    const row = head === undefined ? 0 : shown.of(head.kind).lineHeight;
    const left = (head?.depth ?? 0) * shown.step;
    const middle = {
      x: (left + now.head.width) / 2 + by.x,
      y: (top + bottom) / 2 + by.y,
    };
    return (
      middle.x < 0 || middle.x > now.head.width || middle.y < -row / 2 || middle.y > last + row / 2
    );
  };
  const landingAt = (now: Lifting, point: WindowPoint): LineLanding => {
    const { typing: current, looks: shown, carry: tray } = latest.current;
    if (now.carried && tray?.move(point)) return "nowhere";
    const by = byOf(now, point);
    const away = current.away;
    if (!now.carried && away && isAway(now, by) && away.at(now.lineId, cornerOf(now, by))) {
      return "away";
    }
    return (
      landingAmong(now.lines, current.rules, now.laidOut, now.lineId, by, shown.step) ?? homeOf(now)
    );
  };
  const landsAt = (now: Lifting, land: LineLanding, by: LinePoint): LinePoint => {
    const { typing: current, looks: shown } = latest.current;
    const headDepth = now.lines[now.first]?.depth ?? 0;
    if (land === "away") {
      const corner = current.away?.at(now.lineId, cornerOf(now, by));
      if (corner) {
        return {
          x: corner.x - headDepth * shown.step,
          y: corner.y - (now.laidOut[now.first]?.top ?? 0),
        };
      }
      return { x: 0, y: 0 };
    }
    const landing = land === "nowhere" ? homeOf(now) : land;
    const { lands } = partedLines(now.laidOut, now, landing);
    return { x: (landing.depth - headDepth) * shown.step, y: lands ?? 0 };
  };
  const sameAsLifted = (now: Lifting) => {
    const { lines } = latest.current.typing;
    return (
      lines.length === now.lines.length && lines.every((line, i) => line.id === now.lines[i]?.id)
    );
  };
  const landOwn = (now: Lifting, land: LineLanding, by: LinePoint) => {
    const target = landsAt(now, land, by);
    const landing: Lifting = { ...now, landing: land, phase: "landing" };
    show(landing);
    const landed = () => {
      if (live.current?.serial !== landing.serial) return;
      const { typing: current } = latest.current;
      if (typeof land === "object") current.land(now.lineId, land.to, land.depth);
      else if (land === "away") current.away?.land(now.lineId, cornerOf(now, by));
      end(landing);
    };
    if (reducingMotion()) {
      landed();
      return;
    }
    at.x.to(target.x, paces.settle);
    at.y.to(target.y, paces.settle, landed);
  };

  const heldNow = (lineId: string): Lifting | null => {
    const now = live.current;
    return now?.phase === "held" && now.lineId === lineId ? now : null;
  };

  const liftOf = (lineId: string): LineLift => ({
    lifted: (point) => {
      const { typing: current, looks: shown, carry: tray } = latest.current;
      if (live.current !== null || !current.editable) return;
      const range = liftedWith(current.lines, lineId);
      if (!range) return;
      const each = current.lines.map(({ id }) => laidOut.get(id));
      if (each.some((line) => line === undefined)) return;
      const placed = each as LaidOut[];
      const laid = stackedByHeight(current.lines, placed, shown);
      const head = placed[range.first];
      const headTop = laid[range.first];
      if (!head || !headTop) return;
      if (current.menu) current.closeMenu();
      serial.current += 1;
      const item = tray ? (current.carried?.(lineId) ?? null) : null;
      const now: Lifting = {
        serial: serial.current,
        lineId,
        first: range.first,
        end: range.end,
        lines: current.lines,
        laidOut: laid,
        head: { y: headTop.bottom - head.height, width: head.width },
        from: point,
        landing: { to: range.first, depth: current.lines[range.first]?.depth ?? 0 },
        carried: item !== null,
        phase: "held",
      };
      at.x.set(0);
      at.y.set(0);
      feel("lift");
      show(now);
      scrolling.current?.drag.end();
      const drag = latest.current.dragScroll?.start(() => {
        const was = scrolling.current;
        if (was) liftOf(was.lineId).dragged(was.at);
      });
      scrolling.current = drag ? { drag, lineId, at: point } : null;
      if (!item || !tray) return;
      const points = latest.current.scale() || 1;
      const indent = (current.lines[range.first]?.depth ?? 0) * shown.step * points;
      const room = ((laid[range.end - 1]?.bottom ?? 0) - (laid[range.first]?.top ?? 0)) * points;
      const look = (
        <LiftedWords
          lines={current.lines.slice(range.first, range.end)}
          markers={markersOf(current.lines).slice(range.first, range.end)}
          looks={shown}
          doneBy={latest.current.doneBy}
        />
      );
      views.get(lineId)?.measureInWindow((left, top, width) => {
        if (live.current?.serial !== now.serial) return;
        tray.lift({
          item,
          look,
          row: { left: left + indent, top, width: width - indent, height: room },
          from: point,
          onSettled: () => end(now),
        });
      });
    },
    dragged: (point) => {
      const now = heldNow(lineId);
      if (!now) return;
      const by = byOf(now, point);
      if (!now.carried) {
        at.x.set(by.x);
        at.y.set(by.y);
      }
      if (scrolling.current?.lineId === lineId) {
        scrolling.current.at = point;
        const tray = latest.current.carry;
        scrolling.current.drag.follow(point, now.carried ? tray?.top() : null);
      }
      const land = landingAt(now, point);
      if (sameLanding(land, now.landing)) return;
      if (typeof land === "object" && typeof now.landing === "object") {
        if (land.depth !== now.landing.depth) feel("step");
      }
      show({ ...now, landing: land });
    },
    dropped: (point) => {
      const now = heldNow(lineId);
      if (!now) return;
      scrolling.current?.drag.end();
      const by = byOf(now, point);
      const land = sameAsLifted(now) ? landingAt(now, point) : homeOf(now);
      const { carry: tray, typing: current } = latest.current;
      if (now.carried && tray) {
        const landing = typeof land === "object" ? land : homeOf(now);
        const lands = landsAt(now, landing, by);
        const points = latest.current.scale() || 1;
        const went = tray.drop(point, {
          x: now.from.x + lands.x * points,
          y: now.from.y + lands.y * points - scrolledBy(),
        });
        if (went === "list" && typeof land === "object") {
          current.land(now.lineId, land.to, land.depth);
        }
        show({ ...now, landing: went === "home" ? homeOf(now) : landing, phase: "settling" });
        return;
      }
      feel("land");
      landOwn(now, land, by);
    },
    cancelled: () => {
      const now = heldNow(lineId);
      if (!now) return;
      scrolling.current?.drag.end();
      const { carry: tray } = latest.current;
      if (now.carried && tray) {
        tray.cancel();
        show({ ...now, landing: homeOf(now), phase: "settling" });
        return;
      }
      landOwn(now, homeOf(now), { x: 0, y: 0 });
    },
  });

  return {
    lifted,
    at,
    laidOut,
    views,
    liftOf,
    gripTapped: () => live.current !== null || Date.now() - endedAt.current < gripTapsLetGoForMs,
  };
}

const gripTapsLetGoForMs = 300;

const focusGivenBackAfterLetGoMs = Platform.OS === "web" ? 0 : 500;

function sameLanding(one: LineLanding, other: LineLanding): boolean {
  if (typeof one === "string" || typeof other === "string") return one === other;
  return one.to === other.to && one.depth === other.depth;
}

function LiftedOver({
  lifted,
  lifting,
  looks,
  doneBy,
}: {
  lifted: Lifting;
  lifting: LineLifting;
  looks: LineLooks;
  doneBy: (lineId: string) => string | null;
}) {
  const head = lifted.lines[lifted.first];
  const left = (head?.depth ?? 0) * looks.step;
  return (
    <MovedView
      motion={lifting.at.x}
      look={along}
      style={[
        styles.lifted,
        {
          top: lifted.head.y - spacing.extraSmall,
          left: left - spacing.small,
          width: lifted.head.width - left + 2 * spacing.small,
        },
      ]}
    >
      <MovedView motion={lifting.at.y} look={across}>
        <LiftedSlip
          held={lifted.phase === "held"}
          row={head === undefined ? 0 : looks.of(head.kind).lineHeight}
        >
          <LiftedWords
            lines={lifted.lines.slice(lifted.first, lifted.end)}
            markers={markersOf(lifted.lines).slice(lifted.first, lifted.end)}
            looks={looks}
            doneBy={doneBy}
          />
        </LiftedSlip>
      </MovedView>
    </MovedView>
  );
}

/** A line's tools while any is out: its handle, its menu and the strip over its selected words,
 *  with the typing they act on as it is now. */
type LineTools = {
  handle: boolean;
  menu: LineMenu | null;
  words: boolean;
  typing: LineTyping;
};

/** What a line hands the editor, kept for as long as the line is there. */
type LineHands = {
  lift: LineLift;
  gripTapped: () => boolean;
  onLaidOut: (laidOut: LaidOut) => void;
  onView: (view: HostInstance | null) => void;
  onHover: (over: boolean) => void;
};

/** What a line shows that its place draws: under its words, after it, and beside its words. They
 *  reach the line through context, so that a line renders again only when what it holds changes. */
type LineSlots = {
  below: ReactNode;
  after: ReactNode;
  beside: (words: TextStyle) => ReactNode;
};

const SlotsContext = createContext<LineSlots>({ below: null, after: null, beside: () => null });

function Below() {
  return use(SlotsContext).below;
}

function After() {
  return use(SlotsContext).after;
}

function Beside({ words }: { words: TextStyle }) {
  return use(SlotsContext).beside(words);
}

function byMouse(event: PointerEvent): boolean {
  return event.nativeEvent.pointerType === "mouse";
}

function openFromHandle(menu: LineMenu): boolean {
  return menu.kind === "line" || menu.from === "handle" || menu.from === "add";
}

const unscaled = () => 1;
const notDone = () => null;
const ownInk = () => null;
const holdsNoMore = () => false;
const nothingBelow = () => null;
const nothingBeside = () => null;

const asItIs = (_line: Line, shown: ReactNode) => shown;

const along: MovedLook = { translateX: { at: [0, 1], is: [0, 1] } };
const across: MovedLook = { translateY: { at: [0, 1], is: [0, 1] } };
const showing: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };
const sizing: MovedLook = { scale: { at: [0, 1], is: [0, 1] } };
const drawingDown: MovedLook = { scaleY: { at: [0, 1], is: [0, 1] } };

type Swiping = { from: number; taken: number; across: number };

type EditedLineProps = {
  line: Line;
  liveCaret: number | null;
  first: boolean;
  marker: string | null;
  part: Part | null;
  looks: LineLooks;
  /** The typing as it is now, for what the line does when touched or typed in. */
  typing: { readonly current: LineTyping };
  editable: boolean;
  writer: string | null;
  writers: Writers;
  scale: () => number;
  done: string | null;
  wordsInk: string | null;
  /** Whether something follows the line among the others. */
  followed: boolean;
  tucked: Tucked | null;
  over: boolean;
  fold: Motion;
  closing: MovedLook;
  listed: boolean;
  handwriting: boolean;
  placeholder: string | undefined;
  toolScale: number;
  tools: LineTools | null;
  picked: boolean;
  focusRequest: FocusRequest | null;
  shift: number;
  shiftNow: boolean;
  hidden: boolean;
  hands: LineHands;
};

/** A line that renders again only when what it shows changes, such as its own task ticked, rather
 *  than with every change to the household. Lines and their partings come as new objects with each
 *  change, so they're compared by what they hold. */
const KeptLine = memo(EditedLine, (was, now) => {
  for (const key of Object.keys(now) as (keyof EditedLineProps)[]) {
    if (
      key === "line"
        ? !sameLine(was.line, now.line)
        : key === "part"
          ? !samePart(was.part, now.part)
          : !Object.is(was[key], now[key])
    ) {
      return false;
    }
  }
  return true;
});

function sameLine(one: Line, other: Line): boolean {
  return (
    one.id === other.id &&
    one.kind === other.kind &&
    one.depth === other.depth &&
    one.text === other.text
  );
}

function samePart(one: Part | null, other: Part | null): boolean {
  if (one === null || other === null) return one === other;
  return one.key === other.key && one.fresh === other.fresh && one.by === other.by;
}

function EditedLine({
  line,
  liveCaret,
  first,
  marker,
  part,
  looks,
  typing,
  editable: placeEditable,
  writer,
  writers,
  scale,
  done,
  wordsInk,
  followed,
  tucked,
  over,
  fold,
  closing,
  listed,
  handwriting,
  placeholder,
  toolScale,
  tools,
  picked,
  focusRequest,
  shift,
  shiftNow,
  hidden,
  hands,
}: EditedLineProps) {
  const look = looks.of(line.kind);
  const editable = placeEditable && writer === null;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [height, setHeight] = useState(0);
  const laidWidth = useRef(0);
  const measureWords = () => {
    const measured = wordsHeight(input.current);
    if (measured !== null) setHeight(measured);
  };
  const hinted = placeholder !== undefined && line.text === "";
  const added = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: new words or a hint are measured again.
  useLayoutEffect(() => {
    if (added.current) {
      added.current = false;
      laidWidth.current = fieldWidth(input.current) ?? 0;
      if (!hinted) return;
    }
    measureWords();
  }, [line.text, hinted]);
  const [moves] = useState(() => ({
    along: new Motion(0),
    parting: new Motion(0),
    shift: new Motion(shift),
    showing: new Motion(1),
    sizing: new Motion(1),
    marking: new Motion(1),
    gone: new Motion(0),
    threading: new Motion(1),
  }));
  const [gone, setGone] = useState<{ marker: string; left: number } | null>(null);
  const ink = useTickInk(done);
  const typed = isTyped(line.kind);
  const marked = line.kind === "task" || !typed || marker !== null;
  const start = line.depth * looks.step + (marked ? looks.marker : 0);
  const menu = tools?.menu ?? null;
  const asking = line.kind === "task" && menu?.kind === "kinds" && menu.from === "slash";
  const threads = looks.thread?.threaded(line.kind) ? line.depth : 0;
  const swiping = useRef<Swiping | null>(null);
  const depth = useRef(line.depth);
  depth.current = line.depth;
  const was = useRef({ start, size: look.size, marked, marker, depth: line.depth, asking });

  const followFinger = (now: Swiping) =>
    moves.along.set(now.across / scale() - (depth.current - now.from) * looks.step);

  useLayoutEffect(() => {
    const before = was.current;
    was.current = { start, size: look.size, marked, marker, depth: line.depth, asking };
    if (before.asking !== asking) {
      if (reducingMotion()) moves.marking.set(asking ? 0 : 1);
      else moves.marking.to(asking ? 0 : 1, paces.fade);
    }
    if (threads > 0 && line.depth > before.depth && !reducingMotion()) {
      moves.threading.set(0);
      moves.threading.to(1, paces.touch);
    }
    const now = swiping.current;
    if (now) {
      followFinger(now);
      return;
    }
    if (reducingMotion()) return;
    if (before.start !== start) {
      moves.along.set(before.start - start);
      moves.along.to(0, paces.touch);
    }
    if (before.size !== look.size) {
      moves.sizing.set(before.size / look.size);
      moves.sizing.to(1, paces.fade);
    }
    if (!before.marked && marked) {
      moves.marking.set(0);
      moves.marking.to(1, paces.fade);
    }
    if (before.marked && !marked && before.marker !== null) {
      setGone({ marker: before.marker, left: before.start - looks.marker });
      moves.gone.set(1);
      moves.gone.to(0, paces.fade, () => setGone(null));
    }
  });

  const partKey = part?.key;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new `key` is a new parting.
  useLayoutEffect(() => {
    if (!part || reducingMotion()) return;
    if (part.fresh) {
      moves.showing.set(0);
      moves.showing.to(1, paces.touch);
    } else {
      moves.parting.set(-part.by);
      moves.parting.to(0, paces.touch);
    }
  }, [partKey]);

  const tuckedNow = useRef(tucked);
  tuckedNow.current = tucked;
  const wasTucked = useRef(false);
  const tuckSerial = tucked?.serial ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: each tuck moves the line once.
  useLayoutEffect(() => {
    const now = tuckedNow.current;
    if (!now) {
      if (wasTucked.current) {
        moves.parting.set(0);
        moves.showing.set(1);
      }
      wasTucked.current = false;
      return;
    }
    wasTucked.current = true;
    const reduced = reducingMotion();
    const pace = travelPace(now.way === "away" ? "out" : "in", reduced);
    const ended = () => now.ended?.();
    if (now.way === "away") {
      if (!reduced) moves.parting.to(-now.by, pace);
      if (now.fades) moves.showing.to(0, pace, ended);
      return;
    }
    if (!reduced) {
      moves.parting.set(-now.by);
      moves.parting.to(0, pace);
    }
    if (now.fades) {
      moves.showing.set(0);
      moves.showing.to(1, pace, ended);
    }
  }, [tuckSerial]);

  const shifted = useRef(shift);
  useLayoutEffect(() => {
    if (shift === shifted.current) return;
    shifted.current = shift;
    if (shiftNow || reducingMotion()) moves.shift.set(shift);
    else moves.shift.to(shift, paces.settle);
  });

  const request = focusRequest;
  useEffect(() => {
    if (!request || request.lineId !== line.id) return;
    const node = input.current as unknown as {
      focus(): void;
      setSelection?: (start: number, end: number) => void;
      setSelectionRange?: (start: number, end: number) => void;
    } | null;
    node?.focus();
    const { start, end } = request.selection;
    if (node?.setSelectionRange) node.setSelectionRange(start, end);
    else node?.setSelection?.(start, end);
  }, [request, line.id]);

  const swipe = useLineSwipe(
    {
      moved: (across) => {
        swiping.current ??= { from: depth.current, taken: 0, across: 0 };
        const now = swiping.current;
        now.across = across;
        const want = Math.round(across / scale() / looks.step);
        const settled = depth.current === now.from + now.taken;
        if (settled && want !== now.taken) {
          const by = want > now.taken ? 1 : -1;
          if (typing.current.step(line.id, by)) {
            now.taken += by;
            feel("step");
          }
        }
        followFinger(now);
      },
      ended: () => {
        swiping.current = null;
        moves.along.to(0, paces.touch);
      },
    },
    editable && !hidden,
  );
  const [kept] = useState(() => new FocusKeptFromLift(focusGivenBackAfterLetGoMs));
  const lift: LineLift = {
    ...hands.lift,
    lifted: (at) => {
      const now = typing.current;
      kept.lifted(line.id, now.focused ? now.caret() : null);
      hands.lift.lifted(at);
    },
    dropped: (at) => {
      kept.letGo(Date.now());
      hands.lift.dropped(at);
    },
    cancelled: () => {
      kept.letGo(Date.now());
      hands.lift.cancelled();
    },
  };
  const hold = useLineLift(lift, editable, "hold");
  const grip = useLineLift(lift, editable, "grip");

  const lineHeight = look.lineHeight;
  const words = wordsOf(look, looks, done !== null, wordsInk);
  const markerLook: TextStyle = {
    ...words,
    color: looks.markerColour ?? words.color,
    letterSpacing: undefined,
    textTransform: undefined,
    ...(looks.centredMarkers ? { width: looks.ring, textAlign: "center" } : null),
  };
  const kinds = menu?.kind === "kinds" ? menu : null;
  const fromHandle = menu !== null && openFromHandle(menu);
  const adding = menu?.kind === "kinds" && menu.from === "add";
  const raised = tools !== null;
  return (
    <View
      ref={hands.onView}
      onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) =>
        hands.onLaidOut({ height: layout.height, width: layout.width })
      }
      style={[{ marginTop: first ? 0 : look.above }, raised || over ? styles.raised : null]}
    >
      <MovedView motion={fold} look={closing} style={styles.folds}>
        <MovedView motion={moves.parting} look={across}>
          <MovedView motion={moves.shift} look={across}>
            <MovedView motion={moves.showing} look={showing}>
              <View
                style={[
                  { paddingBottom: look.below ?? 0 },
                  over && looks.paper ? { backgroundColor: looks.paper } : null,
                  hidden ? styles.hidden : null,
                ]}
              >
                <View {...hold} style={raised ? styles.raised : null}>
                  {threads > 0 && looks.thread ? (
                    <Threads
                      count={threads}
                      looks={looks}
                      thread={looks.thread}
                      drawing={moves.threading}
                      above={first ? 0 : look.above}
                      below={followed ? 0 : (look.below ?? 0)}
                    />
                  ) : null}
                  <View
                    {...swipe}
                    role={listed ? "listitem" : undefined}
                    onPointerEnter={(event) => byMouse(event) && hands.onHover(true)}
                    onPointerLeave={(event) => byMouse(event) && hands.onHover(false)}
                    style={[styles.line, picked ? styles.picked : null]}
                  >
                    {writer !== null ? <WriterMark memberId={writer} writers={writers} /> : null}
                    <InScreenPoints
                      left={line.depth * looks.step}
                      top={lineHeight / 2}
                      scale={toolScale}
                    >
                      <LineHandle
                        shown={tools?.handle ?? false}
                        words={line.text}
                        open={menu?.kind === "line"}
                        adding={adding}
                        grip={grip}
                        onAdd={() =>
                          adding ? typing.current.closeMenu() : typing.current.add(line.id)
                        }
                        onGrip={() => {
                          if (hands.gripTapped()) return;
                          if (menu?.kind === "line") typing.current.closeMenu();
                          else typing.current.openLineMenu(line.id);
                        }}
                        onMove={(by) => typing.current.moveLine(line.id, by)}
                      />
                    </InScreenPoints>
                    <InScreenPoints left={start} top={0} scale={toolScale} under={false}>
                      <Lifted shown={tools?.words ?? false} from="above">
                        {tools?.words ? (
                          <WordsStrip
                            typing={tools.typing}
                            turns={tools.typing.turns(line.id)}
                            styles={takesStyles(line.kind)}
                          />
                        ) : null}
                      </Lifted>
                    </InScreenPoints>
                    <InScreenPoints
                      left={fromHandle ? line.depth * looks.step : start}
                      top={Math.max(height, lineHeight)}
                      scale={toolScale}
                      level={1}
                    >
                      <View style={fromHandle ? styles.fromGrip : null}>
                        <Lifted shown={menu !== null} from="below" style={styles.menu}>
                          {tools && kinds ? (
                            <KindsMenu typing={tools.typing} menu={kinds} />
                          ) : tools && menu ? (
                            <LineMenuOf typing={tools.typing} lineId={line.id} />
                          ) : null}
                        </Lifted>
                      </View>
                    </InScreenPoints>
                    {gone ? (
                      <MovedView
                        motion={moves.gone}
                        look={showing}
                        style={[styles.gone, { left: gone.left, top: look.drop }]}
                      >
                        <Text style={[styles.marker, markerLook, { width: looks.marker }]}>
                          {gone.marker}
                        </Text>
                      </MovedView>
                    ) : null}
                    <MovedView
                      motion={moves.along}
                      look={along}
                      style={[styles.row, { paddingLeft: line.depth * looks.step, top: look.drop }]}
                    >
                      {marked ? (
                        <MovedView
                          motion={moves.marking}
                          look={showing}
                          style={{ width: looks.marker }}
                        >
                          {line.kind === "task" ? (
                            <View
                              {...inertOnWeb(asking)}
                              aria-hidden={asking}
                              pointerEvents={asking ? "none" : "auto"}
                            >
                              <TaskRing
                                title={line.text}
                                size={looks.ring}
                                height={lineHeight}
                                ink={ink}
                                onTick={() => typing.current.tick(line.id)}
                              />
                            </View>
                          ) : !typed ? (
                            <View style={[styles.ring, { height: lineHeight }]}>
                              <KindMark
                                kind={line.kind === "note" ? ItemKind.NOTE : ItemKind.EVENT}
                              />
                            </View>
                          ) : (
                            <Text style={[styles.marker, markerLook]}>{marker}</Text>
                          )}
                        </MovedView>
                      ) : null}
                      <MovedView motion={moves.sizing} look={sizing} style={styles.words}>
                        {typed ? null : (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`${lineKindNames[line.kind]}: ${line.text}`}
                            accessibilityHint="Opens it"
                            onPress={() => typing.current.open(line.id)}
                          >
                            <Text style={words}>{line.text}</Text>
                          </Pressable>
                        )}
                        {typed ? (
                          <Handwritten
                            taken={handwriting}
                            text={line.text}
                            look={words}
                            onWritten={
                              editable ? (text) => typing.current.writeIn(line.id, text) : undefined
                            }
                          >
                            <TextInput
                              ref={input}
                              multiline
                              rows={1}
                              scrollEnabled={false}
                              editable={editable}
                              value={line.text}
                              placeholder={
                                placeholder && line.text === "" ? placeholder : undefined
                              }
                              placeholderTextColor={colours.outline}
                              accessibilityLabel={lineKindNames[line.kind]}
                              onChangeText={(text) => typing.current.change(line.id, text)}
                              onFocus={() => {
                                const goes = kept.focused(Date.now());
                                if (goes === "stays") typing.current.focus(line.id);
                                else if (goes) typing.current.caretAt(goes.lineId, goes.selection);
                                else input.current?.blur();
                              }}
                              onBlur={() => typing.current.leave(line.id)}
                              onSelectionChange={({ nativeEvent }) =>
                                typing.current.select(line.id, nativeEvent.selection)
                              }
                              onKeyPress={(event) => {
                                const press = event.nativeEvent as KeyPress & {
                                  isComposing?: boolean;
                                };
                                if (press.isComposing) return;
                                const key = lineKeyOf(press);
                                if (key === null) return;
                                const typesItself = key === "return" || key === "stepIn";
                                if (Platform.OS !== "web" && typesItself) return;
                                if (typing.current.press(key)) event.preventDefault();
                              }}
                              onLayout={({ nativeEvent }) => {
                                if (nativeEvent.layout.width === laidWidth.current) return;
                                laidWidth.current = nativeEvent.layout.width;
                                measureWords();
                              }}
                              onContentSizeChange={({ nativeEvent }) =>
                                setHeight(nativeEvent.contentSize.height)
                              }
                              style={[
                                styles.input,
                                words,
                                { height: Math.max(height, lineHeight) },
                              ]}
                            />
                          </Handwritten>
                        ) : null}
                        {strikes(line) ? (
                          <StrikeThrough text={line.text} look={words} ink={ink} />
                        ) : null}
                        {writer !== null && liveCaret !== null ? (
                          <WriterCaret
                            text={line.text}
                            at={liveCaret}
                            memberId={writer}
                            writers={writers}
                            look={words}
                            height={lineHeight}
                          />
                        ) : null}
                        <Beside words={words} />
                        <Below />
                      </MovedView>
                    </MovedView>
                  </View>
                </View>
                <After />
              </View>
            </MovedView>
          </MovedView>
        </MovedView>
      </MovedView>
    </View>
  );
}

function Handwritten({
  taken,
  text,
  look,
  onWritten,
  children,
}: {
  taken: boolean;
  text: string;
  look: TextStyle;
  onWritten: ((text: string) => void) | undefined;
  children: ReactNode;
}) {
  if (!taken) return children;
  return (
    <FieldHandwriting
      value={text}
      onChangeText={onWritten}
      spaced
      multiline
      inset={0}
      textStyle={look}
    >
      {children}
    </FieldHandwriting>
  );
}

function Threads({
  count,
  looks,
  thread,
  drawing,
  above,
  below,
}: {
  count: number;
  looks: LineLooks;
  thread: NonNullable<LineLooks["thread"]>;
  drawing: Motion;
  above: number;
  below: number;
}) {
  const style = (level: number) => [
    styles.thread,
    {
      left: level * looks.step + (looks.ring - thread.width) / 2,
      width: thread.width,
      backgroundColor: thread.colour,
    },
  ];
  const levels = Array.from({ length: count - 1 }, (_, level) => level);
  return (
    <View aria-hidden style={[styles.threads, { top: -above, bottom: -below }]}>
      {levels.map((level) => (
        <View key={level} style={style(level)} />
      ))}
      <MovedView motion={drawing} look={drawingDown} style={style(count - 1)}>
        {null}
      </MovedView>
    </View>
  );
}

function TaskRing({
  title,
  size,
  height,
  ink,
  onTick,
}: {
  title: string;
  size: number;
  height: number;
  ink: TickInk;
  onTick: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={ink.colour !== null}
      accessibilityLabel={title.trim() === "" ? "Done" : `Done: ${title}`}
      hitSlop={6}
      onPress={onTick}
      style={[styles.ring, { height }]}
    >
      {({ pressed }) => <RingTick size={size} line={strokes.stroke} ink={ink} pressed={pressed} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { position: "relative" },
  threads: { position: "absolute", left: 0, right: 0, pointerEvents: "none" },
  thread: { position: "absolute", top: 0, bottom: 0, transformOrigin: "left top" },
  hidden: { opacity: 0 },
  folds: { transformOrigin: "left top" },
  lifted: { position: "absolute", zIndex: 2, pointerEvents: "none" },
  raised: { zIndex: 1 },
  menu: { marginTop: sizes.typing.handle.gap / 2 },
  fromGrip: { marginLeft: -(sizes.typing.handle.grip + sizes.typing.handle.gap) },
  picked: { backgroundColor: colours.picked },
  row: { flexDirection: "row" },
  words: { flex: 1, transformOrigin: "left top" },
  marker: { fontFamily: families.typed },
  gone: { position: "absolute", top: 0 },
  ring: { justifyContent: "center" },
  input: { padding: 0, margin: 0, borderWidth: 0, outlineStyle: "solid", outlineWidth: 0 },
});
