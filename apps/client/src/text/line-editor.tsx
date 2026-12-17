import {
  type ComponentRef,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Platform,
  type PointerEvent,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextStyle,
  View,
} from "react-native";
import { Lifted } from "../design/menu";
import { feel, reducingMotion } from "../design/motion";
import { Motion, MovedView } from "../design/motion-value";
import type { MovedLook } from "../design/moved-look";
import { useLayout } from "../design/styles";
import { colours, families, paces, sizes, lines as strokes, weights } from "../design/tokens";
import { RingTick, useTickInk } from "../tasks/tick-ink";
import { type KeyPress, lineKeyOf } from "./line-keys";
import { useLineSwipe } from "./line-swipe";
import { InScreenPoints, KindsMenu, LineHandle, LineMenuOf, WordsStrip } from "./line-tools";
import type { LineMenu, LineTyping } from "./line-typing";
import { type Line, type LineKind, takesStyles } from "./lines";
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
  const markers = listMarkers(
    lines.map(({ kind, depth }) => ({
      kind: kind === "task" ? "paragraph" : kind,
      indent: depth,
      runs: [],
    })),
  );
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
  return (
    <>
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
              (menu?.lineId === line.id
                ? openFromHandle(menu)
                : line.id === hovered || (line.id === caretLineId && !phone)),
            menu:
              menu?.lineId === line.id &&
              !writers.byLine.has(line.id) &&
              !(menu.kind === "kinds" && menu.from === "strip")
                ? menu
                : null,
            words: selecting && menu === null && line.id === caretLineId,
          }}
          onHover={(over) => setHovered((was) => (over ? line.id : was === line.id ? null : was))}
        />
      ))}
    </>
  );
}

type LineTools = {
  scale: number;
  handle: boolean;
  menu: LineMenu | null;
  words: boolean;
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
  onHover: (over: boolean) => void;
}) {
  const look = looks.of(line.kind);
  const editable = placeEditable && writer === null;
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [height, setHeight] = useState(0);
  const [moves] = useState(() => ({
    along: new Motion(0),
    parting: new Motion(0),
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
    editable,
  );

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
    <MovedView
      motion={moves.parting}
      look={across}
      style={[{ marginTop: first ? 0 : look.above }, raised ? styles.raised : null]}
    >
      <MovedView motion={moves.showing} look={showing}>
        <View
          {...swipe}
          onPointerEnter={(event) => byMouse(event) && onHover(true)}
          onPointerLeave={(event) => byMouse(event) && onHover(false)}
          style={[styles.line, typing.picked.has(line.id) ? styles.picked : null]}
        >
          {writer !== null ? <WriterMark memberId={writer} writers={writers} /> : null}
          <InScreenPoints left={line.depth * looks.step} top={lineHeight / 2} scale={tools.scale}>
            <LineHandle
              shown={tools.handle}
              words={line.text}
              open={menu?.kind === "line"}
              onAdd={() => typing.addBelow(line.id)}
              onGrip={() =>
                menu?.kind === "line" ? typing.closeMenu() : typing.openLineMenu(line.id)
              }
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
              <Text style={[styles.marker, marking, { width: looks.marker }]}>{gone.marker}</Text>
            </MovedView>
          ) : null}
          <MovedView
            motion={moves.along}
            look={along}
            style={[styles.row, { paddingLeft: line.depth * looks.step, top: look.drop }]}
          >
            {marked ? (
              <MovedView motion={moves.marking} look={showing} style={{ width: looks.marker }}>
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
                        fontWeight: look.weight ?? (look.bold ? weights.bold : weights.regular),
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
      </MovedView>
    </MovedView>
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
