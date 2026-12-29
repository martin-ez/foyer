import { holdsWords, linkAlone, type PictureValue, type RowKind } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { memo, useRef } from "react";
import {
  type GestureResponderEvent,
  type HostInstance,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Money } from "../budget/money";
import { stylesFrom, useDesign } from "../design/design";
import { ItemName } from "../design/item-name";
import { ItemMark, MoreInside, UnfoldMark } from "../design/marks";
import { Picture } from "../design/picture";
import { useTicking } from "../design/ticking";
import type { TextKind } from "../design/tokens";
import { keepsCaret, opensWithEnter } from "../design/views";
import { useFit, WholeWords } from "../design/whole-words";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { DetailsLine } from "../frame/item-row";
import { useIsOpened } from "../frame/parts";
import { TickButton } from "../frame/tick-button";
import { useClock } from "../household/clock";
import { isSame, useHousehold, useRead, useView } from "../household/household-context";
import { type DatedFacts, type ItemFacts, itemFacts } from "../household/item-facts";
import { useIsOver } from "../household/use-is-over";
import { pictureOf } from "../pictures/picture-of";
import { PictureRow } from "../pictures/picture-row";
import type { Writer } from "../sync/sync";
import { useClickOnItem } from "./clicks";
import { usesMouse } from "./desk";
import type { At, On } from "./editor";
import { useCanWrite, useEditor, useOn, useTyped } from "./editor-context";
import { typeName } from "./line-types";
import { LineWords, useLineWords, useNamesIn } from "./line-words";
import { LinkedItem } from "./linked-item";
import type { Paper } from "./paper";
import { arrowUnderTall, foldTall, useRowParts } from "./row-pieces";
import { RowPlace } from "./row-place";
import { TypingField } from "./typing-field";
import { piecesOf } from "./words";
import { WrittenWords } from "./written-words";

/** What a row is given of the page it's on: where it is, and what it's counted as among numbers. */
export type RowProps = {
  paper: Paper;
  id: string;
  parentId: string;
  number: number | null;
  /** The only row there is, which says that anything can be written. */
  alone: boolean;
  /** Whether the page leaves out all the items inside it, so there's nothing to unfold. */
  isCleared?: boolean;
  /** What tells the row from others of the same item on the page. */
  place?: string;
};

type LineFacts = { kind: LineKind; text: string; picture: PictureValue | null };

/** A row of a page: a line of words, or an item. Its words can be typed in where they are. */
export const Row = memo(function Row({
  paper,
  id,
  parentId,
  number,
  alone,
  isCleared = false,
  place = id,
}: RowProps) {
  const clock = useClock();
  const item = useView((view) => {
    const found = view.item(id);
    return found ? itemFacts(view, found, { clock, since: paper.since }) : null;
  });
  const line = useView((view): LineFacts | null => {
    const found = view.rows.line.get(id);
    return found ? { kind: found.kind, text: found.text, picture: pictureOf(found) } : null;
  });
  const writer = useRead(useHousehold().writers, (writers) => writers.get(id) ?? null);
  const linked = useView((view) => {
    const found = view.rows.line.get(id);
    const itemId = found ? linkAlone(found) : null;
    return itemId !== null && view.item(itemId) ? itemId : null;
  });
  const at = { paper, id, parentId, isTitle: false };
  const isOn = useOn(at) !== null;
  const isInner = parentId !== paper.id;
  if (item) {
    const unfolds = !isInner && !isCleared;
    return <ItemOf {...{ at, item, writer, place, isInner, unfolds }} />;
  }
  if (!line) return null;
  if (line.picture) {
    return <PictureRow at={at} picture={line.picture} text={line.text} writer={writer} />;
  }
  if (!holdsWords(line)) return <UnknownLine at={at} line={line} writer={writer} />;
  if (linked && !isOn && !writer?.typed) return <LinkOf at={at} itemId={linked} writer={writer} />;
  return <LineOf at={at} line={line} writer={writer} number={number} alone={alone} />;
});

/** The row of an item in a list of what's on a day, such as Today. A tap opens its page: only what
 *  someone just added there is typed in where it is. */
export const DatedRow = memo(function DatedRow({
  paper,
  item,
}: {
  paper: Paper;
  item: DatedFacts;
}) {
  const { id, parentId, place, overAt } = item;
  const isOver = useIsOver(overAt);
  const writer = useRead(useHousehold().writers, (writers) => writers.get(id) ?? null);
  const at = { paper, id, parentId, isTitle: false };
  return <ItemOf {...{ at, item, writer, place, isOver }} isInner={false} unfolds />;
}, isSame);

function ItemOf({
  at,
  item,
  writer,
  place,
  isInner,
  unfolds,
  isOver = false,
}: {
  at: At;
  item: ItemFacts;
  writer: Writer | null;
  place: string;
  isInner: boolean;
  unfolds: boolean;
  isOver?: boolean;
}) {
  const { paper, id } = at;
  const editor = useEditor();
  const household = useHousehold();
  const { open: openPage, prepare } = useFrame();
  const { grow } = useDesign();
  const styles = useStyles();
  const on = useOn(at);
  const typed = useTyped(id);
  const unfolded = useRead(paper.unfolded, (all) => all.has(place));
  const isListed = paper.day !== null;
  const isTypingHere = useRead(editor.on, (now) => now?.paper === paper);
  const isTyping = isListed ? on !== null : isTypingHere;
  const canWrite = useCanWrite(id, on !== null, writer) && isTyping;
  const pen = item.tickedBy === null ? null : household.penOf(item.tickedBy);
  const ticking = useTicking(pen !== null);
  const parts = useRowParts(id, place);
  const isGrey = isOver && on === null;
  const name = typed ?? writer?.typed?.text ?? item.name;
  const spoken = name || "No name";
  const way = isListed ? "listed" : "row";
  const clicked = useClickOnItem(at, parts, way, place);
  const isOpened = useIsOpened(id, place);
  const openAlone = () => openPage(id, way, place);
  const open = (event?: GestureResponderEvent) => {
    if (event && clicked(event.nativeEvent as unknown as MouseEvent)) return;
    if (isTyping && !canWrite) editor.sayWhyNot(id);
    else openAlone();
  };
  const folds = item.inside === "tasks" && unfolds && !isOpened;
  const words = useRef<HostInstance>(null);
  const besideArrow = useFit(words, name, "item", folds ? grow(arrowWide) : 0);
  const byFold = folds ? (besideArrow.fit ? "under" : "beside") : null;
  const hasArrow = on !== null || usesMouse();
  const openThis = () => (on ? editor.open(on, place) : openAlone());
  const isTurning = useIsTurning(on);
  const hint = item.habit ? habitHint : item.task ? "What needs doing?" : "What is it?";
  return (
    <RowPlace
      at={at}
      place={place}
      parts={parts}
      writer={writer}
      isInner={isInner}
      opens={name === "" || isTurning ? null : { name: spoken, byFold, onPress: openThis }}
      {...clicksOf(clicked)}
    >
      <View style={styles.item}>
        <ItemMark
          ref={parts.mark}
          mark={item.mark}
          hue={item.hue}
          isOver={isGrey}
          ticking={ticking.motion}
          {...(pen ? { tickedBy: pen } : {})}
        />
        <View
          ref={words}
          onLayout={besideArrow.look}
          style={[
            styles.words,
            hasArrow && byFold === "beside" && styles.besideArrow,
            hasArrow && byFold === "under" && styles.overArrow,
          ]}
        >
          <WholeWords words={name} kind="item" isTyped={canWrite}>
            {(shown) => (
              <>
                <View aria-hidden={canWrite || undefined} style={styles.drawn}>
                  <ItemName
                    ref={parts.name}
                    name={shown}
                    kind="item"
                    ticking={ticking}
                    isOver={isGrey}
                    {...(on ? { nameless: hint } : {})}
                    {...(pen ? { tickedBy: pen } : {})}
                  />
                </View>
                {canWrite ? (
                  <TypingField
                    at={at}
                    shown={name}
                    kind="item"
                    label={item.habit ? "Habit" : item.task ? "Task" : "Name"}
                  />
                ) : null}
              </>
            )}
          </WholeWords>
          <DetailsLine {...item.details} isOver={isGrey} />
        </View>
        {item.amount ? <Money two={{ now: item.amount, was: null }} kind="amount" /> : null}
        {folds ? (
          <View style={styles.foldPlace} />
        ) : isOpened || item.inside === "nothing" ? null : (
          <MoreInside />
        )}
      </View>
      {canWrite ? null : (
        <Pressable
          ref={parts.opens}
          role="link"
          aria-label={spoken}
          onPressIn={isTyping ? undefined : () => prepare(id, way)}
          onPress={open}
          {...opensWithEnter(() => open())}
          style={StyleSheet.absoluteFill}
        />
      )}
      {item.task ? (
        <View {...keepsCaret} style={styles.tickPlace}>
          <TickButton
            name={spoken}
            ticked={pen !== null}
            onPress={() => editor.tick(id, item.occurrence, pen === null)}
          />
        </View>
      ) : isListed ? null : (
        <Pressable
          role="button"
          aria-label={`Change the icon of ${spoken}`}
          {...keepsCaret}
          onPress={() => editor.openFor(at, "icon")}
          style={[styles.tickPlace, styles.markButton]}
        />
      )}
      {folds ? (
        <Pressable
          role="button"
          aria-expanded={unfolded}
          aria-label={`${unfolded ? "Hide" : "Show"} what’s inside ${spoken}`}
          {...keepsCaret}
          onPress={() => paper.turn(place)}
          style={styles.fold}
        >
          <UnfoldMark unfolded={unfolded} />
        </Pressable>
      ) : null}
    </RowPlace>
  );
}

function useIsTurning(on: On | null): boolean {
  return useRead(useEditor().slash, (list) => on !== null && list !== null);
}

function clicksOf(clicked: (event: MouseEvent) => boolean) {
  return { onClick: clicked } as object;
}

function LinkOf({ at, itemId, writer }: { at: At; itemId: string; writer: Writer | null }) {
  const { paper, id } = at;
  const parts = useRowParts(id);
  return (
    <RowPlace at={at} parts={parts} writer={writer}>
      <LinkedItem ref={parts.opens} id={itemId} row={id} since={paper.since} />
    </RowPlace>
  );
}

const textKinds: Partial<Record<LineKind, TextKind>> = {
  [LineKind.HEADING]: "heading",
  [LineKind.SMALL_HEADING]: "smallHeading",
};

function LineOf({
  at,
  line,
  writer,
  number,
  alone,
}: {
  at: At;
  line: LineFacts;
  writer: Writer | null;
  number: number | null;
  alone: boolean;
}) {
  const { paper } = at;
  const editor = useEditor();
  const styles = useStyles();
  const parts = useRowParts(at.id);
  const now = useLineWords(at, line.text, writer, parts);
  const { on, words } = now;
  const isTurning = useIsTurning(on);
  const kind = textKinds[line.kind] ?? "text";
  const isPlain = line.kind === LineKind.TEXT;
  const hint =
    isPlain && alone ? "Write anything here" : isPlain && on && usesMouse() ? moreHint : "";
  const top = {
    heading: styles.headingTop,
    smallHeading: styles.smallHeadingTop,
    text: styles.textTop,
  }[kind as "heading" | "smallHeading" | "text"];
  const isHeading = kind !== "text";
  return (
    <RowPlace
      at={at}
      parts={parts}
      writer={writer}
      style={now.canWrite && styles.writable}
      opens={
        words === "" || paper.onlyWords || !now.canWrite || isTurning
          ? null
          : { name: words, top, onPress: () => editor.open(at) }
      }
      {...now.startsWhereTapped}
    >
      <View style={[styles.line, top]}>
        {line.kind === LineKind.BULLET ? (
          <Words kind="text" aria-hidden style={styles.bullet}>
            •
          </Words>
        ) : null}
        {line.kind === LineKind.NUMBER ? (
          <Words kind="text" aria-hidden style={styles.number}>{`${number ?? 1}.`}</Words>
        ) : null}
        <View
          {...(isHeading ? { role: "heading", "aria-level": kind === "heading" ? 2 : 3 } : {})}
          style={styles.words}
        >
          <LineWords
            at={at}
            now={now}
            parts={parts}
            kind={kind}
            hint={hint}
            label={typeName(line.kind as RowKind)}
          />
        </View>
      </View>
      {on && isPlain && words === "" && !paper.onlyWords ? <AddPicture /> : null}
    </RowPlace>
  );
}

function AddPicture() {
  const { pictures } = useEditor();
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label="Add a picture"
      {...keepsCaret}
      onPress={() => pictures.pick()}
      style={styles.addPicture}
    >
      <Picture icon="picture" size={20} line="strong" tone="faint" />
    </Pressable>
  );
}

/** What a habit says in place of a name while there's none. */
export const habitHint = "What would you like to do often?";

const moreHint = "Write, or / for more";

function UnknownLine({ at, line, writer }: { at: At; line: LineFacts; writer: Writer | null }) {
  const styles = useStyles();
  const parts = useRowParts(at.id);
  const nameOf = useNamesIn(line.text);
  return (
    <RowPlace at={at} parts={parts} writer={writer}>
      <View style={styles.unknown}>
        <Words kind="text" tone="label">
          Something this Foyer is too old to show
        </Words>
        {line.text === "" ? null : (
          <WrittenWords pieces={piecesOf(line.text, nameOf)} kind="text" linksOpen />
        )}
      </View>
    </RowPlace>
  );
}

const arrowWide = 22;

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  writable: { cursor: "text" } as object,
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.mark,
    paddingVertical: spacing.row,
    paddingHorizontal: spacing.page,
  },
  words: { flex: 1, minWidth: 0 },
  besideArrow: { paddingRight: grow(arrowWide) },
  overArrow: { minHeight: grow(foldTall + arrowUnderTall) - 2 * spacing.row },
  drawn: { zIndex: 1, pointerEvents: "none" },
  tickPlace: {
    position: "absolute",
    left: spacing.page - grow(11),
    top: spacing.row - grow(11),
    width: sizes.touch,
    height: sizes.touch,
  },
  markButton: { borderRadius: sizes.touch },
  foldPlace: { width: grow(31) },
  fold: {
    position: "absolute",
    right: spacing.page - grow(13),
    top: 0,
    width: sizes.touch,
    height: grow(foldTall),
    alignItems: "center",
    justifyContent: "center",
  },
  line: {
    flexDirection: "row",
    gap: spacing.beside,
    paddingHorizontal: spacing.page,
    paddingBottom: spacing.text,
  },
  textTop: { paddingTop: spacing.text },
  headingTop: { paddingTop: spacing.heading },
  smallHeadingTop: { paddingTop: spacing.mark },
  bullet: { width: grow(14), textAlign: "center" },
  number: { minWidth: grow(18) },
  unknown: { paddingVertical: spacing.text, paddingHorizontal: spacing.page },
  addPicture: {
    position: "absolute",
    right: grow(8),
    top: spacing.text - grow(7),
    width: sizes.touch,
    height: grow(40),
    alignItems: "center",
    justifyContent: "center",
  },
}));
