import {
  type ComponentRef,
  type ReactNode,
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
import { feel, reducingMotion } from "../design/motion";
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
  weights,
} from "../design/tokens";
import { RingTick, useTickInk } from "../tasks/tick-ink";
import {
  type LaidOutLine,
  type LineLanding,
  type LinePoint,
  landingAmong,
  partedLines,
} from "./lifted-lines";
import { LiftedSlip, LiftedWords } from "./lifted-look";
import { type KeyPress, lineKeyOf } from "./line-keys";
import { useLineLift } from "./line-lift";
import type { LineLift, WindowPoint } from "./line-lifting";
import { useLineSwipe } from "./line-swipe";
import { InScreenPoints, KindsMenu, LineHandle, LineMenuOf, WordsStrip } from "./line-tools";
import type { LineMenu, LineTyping } from "./line-typing";
import { type Line, type LineKind, liftedWith, takesStyles } from "./lines";
import { listMarkers } from "./text-groups";
import { useTypingStrip } from "./typing-strip";
import { noWriters, WriterMark, type Writers } from "./writer-mark";

/** What each kind of line is called, as its field is labelled for screen readers. */
export const lineKindNames: Record<LineKind, string> = {
  paragraph: "Text",
  heading1: "Heading 1",
  heading2: "Heading 2",
  heading3: "Heading 3",
  task: "Task",
  bulleted: "Bulleted item",
  numbered: "Numbered item",
};

/** How a kind of line is set: its type size, line height and weight, in points, the space above
 *  it after another line, and how far its words sit below where its line box sets them. Its ink,
 *  family, letter spacing and capitals are the place's unless it says otherwise. */
export type LineLook = {
  size: number;
  lineHeight: number;
  bold: boolean;
  weight?: TextStyle["fontWeight"];
  above: number;
  drop: number;
  colour?: string;
  family?: string;
  letterSpacing?: number;
  capitals?: boolean;
};

/** What a place draws of a line besides its field, such as the item it is: a `mark` in place of
 *  its ring or its list's marker, `words` in place of its field, which then can't be typed in, and
 *  what lies `under` its words, such as a task's date. */
export type LineRow = { mark?: ReactNode; words?: ReactNode; under?: ReactNode };

/** How a place sets its lines: each kind's look, the ink and family of their words, how far a step
 *  in goes, how wide the column before a list item's words is, and a task's ring. A list's markers
 *  are in `markerColour`, or the words' ink, and `centredMarkers` centres them over a ring. */
export type LineLooks = {
  of(kind: LineKind): LineLook;
  colour: string;
  family: string;
  step: number;
  marker: number;
  ring: number;
  markerColour?: string;
  centredMarkers?: boolean;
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

/** The lines a place holds, each typed in its own field in the place's look, with the tools to type
 *  them, but for the lines `writers` gives to others. `scale` and `toolScale` give how many screen
 *  points a line's point is now and as the lines rest, `doneBy` who ticked a task. */
export function LineEditor({
  typing,
  looks,
  editable,
  scale = unscaled,
  toolScale = 1,
  doneBy = notDone,
  rowOf = noRow,
  placeholder,
  writers = noWriters,
}: {
  typing: LineTyping;
  looks: LineLooks;
  editable: boolean;
  scale?: () => number;
  toolScale?: number;
  doneBy?: (lineId: string) => string | null;
  /** What the place draws of a line besides its field. */
  rowOf?: (line: Line) => LineRow | null;
  placeholder?: string;
  writers?: Writers;
}) {
  const { lines, caretLineId, menu, selecting } = typing;
  const [hovered, setHovered] = useState<string | null>(null);
  const phone = useLayout().device === "phone";
  useTypingStrip(typing, editable && typing.focused && caretLineId !== null);
  const markers = markersOf(lines);
  const seen = useRef<ReadonlySet<string> | null>(null);
  const fresh = seen.current ? lines.filter(({ id }) => !seen.current?.has(id)) : [];
  const firstFresh = lines.findIndex(({ id }) => fresh.some((line) => line.id === id));
  const key = fresh.map(({ id }) => id).join(" ");
  const by = fresh.reduce(
    (sum, { kind }) => sum + looks.of(kind).lineHeight + looks.of(kind).above,
    0,
  );
  useLayoutEffect(() => {
    seen.current = new Set(lines.map(({ id }) => id));
  });
  const partOf = (line: Line, index: number): Part | null => {
    if (firstFresh < 0 || index < firstFresh) return null;
    const isFresh = fresh.includes(line);
    return { key, fresh: isFresh, by: isFresh ? 0 : by };
  };
  const lifting = useLineLifting(typing, looks, scale, doneBy);
  const { lifted } = lifting;
  const shifts = lifted ? shiftsOf(lifted) : noShifts;
  const hidden = lifted ? lifted.lines.slice(lifted.first, lifted.end).map(({ id }) => id) : [];
  return (
    <View>
      {lines.map((line, index) => (
        <EditedLine
          key={line.id}
          line={line}
          first={index === 0}
          marker={markers[index] ?? null}
          part={partOf(line, index)}
          looks={looks}
          typing={typing}
          editable={editable}
          writer={writers.byLine.get(line.id) ?? null}
          writers={writers}
          scale={scale}
          done={line.kind === "task" ? doneBy(line.id) : null}
          row={rowOf(line)}
          placeholder={index === 0 && lines.length === 1 ? placeholder : undefined}
          tools={{
            scale: toolScale,
            handle:
              editable &&
              !writers.byLine.has(line.id) &&
              !selecting &&
              (lifted === null || lifted.lineId === line.id) &&
              (menu?.lineId === line.id
                ? openFromHandle(menu)
                : line.id === hovered || (line.id === caretLineId && !phone)),
            menu:
              lifted === null &&
              menu?.lineId === line.id &&
              !writers.byLine.has(line.id) &&
              !(menu.kind === "kinds" && menu.from === "strip")
                ? menu
                : null,
            words: lifted === null && selecting && menu === null && line.id === caretLineId,
          }}
          moving={{
            lift: lifting.liftOf(line.id),
            shift: shifts.get(line.id) ?? 0,
            now: lifted === null || lifted.phase === "settling",
            hidden: hidden.includes(line.id),
            onLaidOut: (laidOut) => lifting.laidOut.set(line.id, laidOut),
            onView: (view) => {
              if (view) lifting.views.set(line.id, view);
              else lifting.views.delete(line.id);
            },
            gripTapped: lifting.gripTapped,
          }}
          onHover={(over) => setHovered((was) => (over ? line.id : was === line.id ? null : was))}
        />
      ))}
      {lifted && !lifted.carried ? (
        <LiftedOver lifted={lifted} lifting={lifting} looks={looks} doneBy={doneBy} />
      ) : null}
    </View>
  );
}

const noShifts: ReadonlyMap<string, number> = new Map();

function markersOf(lines: readonly Line[]): (string | null)[] {
  return listMarkers(
    lines.map(({ kind, depth }) => ({
      kind: kind === "task" ? "paragraph" : kind,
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
  const [lifted, setLifted] = useState<Lifting | null>(null);
  const live = useRef<Lifting | null>(null);
  const serial = useRef(0);
  const endedAt = useRef(0);
  const [laidOut] = useState(() => new Map<string, LaidOut>());
  const [views] = useState(() => new Map<string, HostInstance>());
  const [at] = useState(() => ({ x: new Motion(0), y: new Motion(0) }));
  const latest = useRef({ typing, looks, scale, doneBy, carry });
  latest.current = { typing, looks, scale, doneBy, carry };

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
  const byOf = (now: Lifting, point: WindowPoint): LinePoint => {
    const points = latest.current.scale() || 1;
    return { x: (point.x - now.from.x) / points, y: (point.y - now.from.y) / points };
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
      const by = byOf(now, point);
      const land = sameAsLifted(now) ? landingAt(now, point) : homeOf(now);
      const { carry: tray, typing: current } = latest.current;
      if (now.carried && tray) {
        const landing = typeof land === "object" ? land : homeOf(now);
        const lands = landsAt(now, landing, by);
        const points = latest.current.scale() || 1;
        const went = tray.drop(point, {
          x: now.from.x + lands.x * points,
          y: now.from.y + lands.y * points,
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

type LineTools = {
  scale: number;
  handle: boolean;
  menu: LineMenu | null;
  words: boolean;
};

type LineMoving = {
  lift: LineLift;
  shift: number;
  now: boolean;
  hidden: boolean;
  onLaidOut: (laidOut: LaidOut) => void;
  onView: (view: HostInstance | null) => void;
  gripTapped: () => boolean;
};

function byMouse(event: PointerEvent): boolean {
  return event.nativeEvent.pointerType === "mouse";
}

function openFromHandle(menu: LineMenu): boolean {
  return menu.kind === "line" || menu.from === "handle";
}

const unscaled = () => 1;
const notDone = () => null;
const noRow = () => null;
const along: MovedLook = { translateX: { at: [0, 1], is: [0, 1] } };
const across: MovedLook = { translateY: { at: [0, 1], is: [0, 1] } };
const showing: MovedLook = { opacity: { at: [0, 1], is: [0, 1] } };
const sizing: MovedLook = { scale: { at: [0, 1], is: [0, 1] } };

type Swiping = { from: number; taken: number; across: number };

function EditedLine({
  line,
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
  row,
  placeholder,
  tools,
  moving,
  onHover,
}: {
  line: Line;
  first: boolean;
  marker: string | null;
  part: Part | null;
  looks: LineLooks;
  typing: LineTyping;
  editable: boolean;
  writer: string | null;
  writers: Writers;
  scale: () => number;
  done: string | null;
  row: LineRow | null;
  placeholder: string | undefined;
  tools: LineTools;
  moving: LineMoving;
  onHover: (over: boolean) => void;
}) {
  const look = looks.of(line.kind);
  const editable = placeEditable && writer === null;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [height, setHeight] = useState(0);
  const [moves] = useState(() => ({
    along: new Motion(0),
    parting: new Motion(0),
    shift: new Motion(moving.shift),
    showing: new Motion(1),
    sizing: new Motion(1),
    marking: new Motion(1),
    gone: new Motion(0),
  }));
  const [gone, setGone] = useState<{ marker: string; left: number } | null>(null);
  const marked = line.kind === "task" || marker !== null || row?.mark !== undefined;
  const start = line.depth * looks.step + (marked ? looks.marker : 0);
  const swiping = useRef<Swiping | null>(null);
  const depth = useRef(line.depth);
  depth.current = line.depth;
  const was = useRef({ start, size: look.size, marked, marker });

  const followFinger = (now: Swiping) =>
    moves.along.set(now.across / scale() - (depth.current - now.from) * looks.step);

  useLayoutEffect(() => {
    const before = was.current;
    was.current = { start, size: look.size, marked, marker };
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

  const shifted = useRef(moving.shift);
  useLayoutEffect(() => {
    const { shift, now } = moving;
    if (shift === shifted.current) return;
    shifted.current = shift;
    if (now || reducingMotion()) moves.shift.set(shift);
    else moves.shift.to(shift, paces.settle);
  });

  const request = typing.focusRequest;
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
          if (typing.step(line.id, by)) {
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
    editable && !moving.hidden,
  );
  const hold = useLineLift(moving.lift, editable, "hold");
  const grip = useLineLift(moving.lift, editable, "grip");

  const lineHeight = look.lineHeight;
  const words = {
    fontSize: look.size,
    lineHeight,
    fontFamily: look.family ?? looks.family,
    color: look.colour ?? looks.colour,
    letterSpacing: look.letterSpacing,
    textTransform: look.capitals ? ("uppercase" as const) : undefined,
  };
  const marking = {
    ...words,
    color: looks.markerColour ?? looks.colour,
    letterSpacing: undefined,
    textTransform: undefined,
    ...(looks.centredMarkers ? { width: looks.ring, textAlign: "center" as const } : null),
  };
  const { menu } = tools;
  const kinds = menu?.kind === "kinds" ? menu : null;
  const fromHandle = menu !== null && (menu.kind === "line" || menu.from === "handle");
  const raised = tools.handle || menu !== null || tools.words;
  return (
    <View
      ref={moving.onView}
      onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) =>
        moving.onLaidOut({ height: layout.height, width: layout.width })
      }
      style={[{ marginTop: first ? 0 : look.above }, raised ? styles.raised : null]}
    >
      <MovedView motion={moves.parting} look={across}>
        <MovedView motion={moves.shift} look={across}>
          <MovedView motion={moves.showing} look={showing}>
            <View {...hold} style={moving.hidden ? styles.hidden : null}>
              <View
                {...swipe}
                onPointerEnter={(event) => byMouse(event) && onHover(true)}
                onPointerLeave={(event) => byMouse(event) && onHover(false)}
                style={[styles.line, typing.picked.has(line.id) ? styles.picked : null]}
              >
                {writer !== null ? <WriterMark memberId={writer} writers={writers} /> : null}
                <InScreenPoints
                  left={line.depth * looks.step}
                  top={lineHeight / 2}
                  scale={tools.scale}
                >
                  <LineHandle
                    shown={tools.handle}
                    words={line.text}
                    open={menu?.kind === "line"}
                    grip={grip}
                    onAdd={() => typing.addBelow(line.id)}
                    onGrip={() => {
                      if (moving.gripTapped()) return;
                      if (menu?.kind === "line") typing.closeMenu();
                      else typing.openLineMenu(line.id);
                    }}
                    onMove={(by) => typing.moveLine(line.id, by)}
                  />
                </InScreenPoints>
                <InScreenPoints left={start} top={0} scale={tools.scale} under={false}>
                  <Lifted shown={tools.words} from="above">
                    <WordsStrip typing={typing} styles={takesStyles(line.kind)} />
                  </Lifted>
                </InScreenPoints>
                <InScreenPoints
                  left={fromHandle ? line.depth * looks.step : start}
                  top={Math.max(height, lineHeight)}
                  scale={tools.scale}
                >
                  <View style={fromHandle ? styles.fromGrip : null}>
                    <Lifted shown={menu !== null} from="below" style={styles.menu}>
                      {kinds ? (
                        <KindsMenu typing={typing} menu={kinds} />
                      ) : menu ? (
                        <LineMenuOf typing={typing} lineId={line.id} />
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
                    <Text style={[styles.marker, marking, { width: looks.marker }]}>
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
                      {row?.mark !== undefined ? (
                        <View style={[styles.mark, { height: lineHeight }]}>{row.mark}</View>
                      ) : line.kind === "task" ? (
                        <TaskRing
                          size={looks.ring}
                          height={lineHeight}
                          done={done}
                          title={line.text}
                          onTick={() => typing.tick(line.id)}
                        />
                      ) : (
                        <Text style={[styles.marker, marking]}>{marker}</Text>
                      )}
                    </MovedView>
                  ) : null}
                  <View style={styles.column}>
                    {row?.words !== undefined ? (
                      row.words
                    ) : (
                      <MovedView motion={moves.sizing} look={sizing} style={styles.words}>
                        <TextInput
                          ref={input}
                          multiline
                          rows={1}
                          scrollEnabled={false}
                          editable={editable}
                          value={line.text}
                          placeholder={placeholder && line.text === "" ? placeholder : undefined}
                          placeholderTextColor={colours.faint}
                          accessibilityLabel={lineKindNames[line.kind]}
                          onChangeText={(text) => typing.change(line.id, text)}
                          onFocus={() => typing.focus(line.id)}
                          onBlur={() => typing.leave(line.id)}
                          onSelectionChange={({ nativeEvent }) =>
                            typing.select(line.id, nativeEvent.selection)
                          }
                          onKeyPress={(event) => {
                            const press = event.nativeEvent as KeyPress & { isComposing?: boolean };
                            if (press.isComposing) return;
                            const key = lineKeyOf(press);
                            if (key === null) return;
                            const typesItself = key === "return" || key === "stepIn";
                            if (Platform.OS !== "web" && typesItself) return;
                            if (typing.press(key)) event.preventDefault();
                          }}
                          onContentSizeChange={({ nativeEvent }) =>
                            setHeight(nativeEvent.contentSize.height)
                          }
                          style={[
                            styles.input,
                            words,
                            {
                              fontWeight:
                                look.weight ?? (look.bold ? weights.bold : weights.regular),
                              height: Math.max(height, lineHeight),
                            },
                          ]}
                        />
                      </MovedView>
                    )}
                    {row?.under}
                  </View>
                </MovedView>
              </View>
            </View>
          </MovedView>
        </MovedView>
      </MovedView>
    </View>
  );
}

function TaskRing({
  size,
  height,
  done,
  title,
  onTick,
}: {
  size: number;
  height: number;
  done: string | null;
  title: string;
  onTick: () => void;
}) {
  const ink = useTickInk(done);
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={done !== null}
      accessibilityLabel={title.trim() === "" ? "Done" : `Done: ${title.trim()}`}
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
  hidden: { opacity: 0 },
  lifted: { position: "absolute", zIndex: 2, pointerEvents: "none" },
  raised: { zIndex: 1 },
  menu: { marginTop: sizes.typing.handle.gap / 2 },
  fromGrip: { marginLeft: -(sizes.typing.handle.grip + sizes.typing.handle.gap) },
  picked: { backgroundColor: colours.picked },
  row: { flexDirection: "row" },
  column: { flex: 1, minWidth: 0 },
  words: { transformOrigin: "left top" },
  mark: { justifyContent: "center" },
  marker: { fontFamily: families.typed },
  gone: { position: "absolute", top: 0 },
  ring: { justifyContent: "center" },
  input: { padding: 0, margin: 0, borderWidth: 0, outlineStyle: "solid", outlineWidth: 0 },
});
