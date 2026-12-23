import { holdsWords, itemsLinkedIn, type RowKind } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Money } from "../budget/money";
import { stylesFrom } from "../design/design";
import { hasMouse } from "../design/device";
import { ItemName } from "../design/item-name";
import { ItemMark, MoreInside, UnfoldMark } from "../design/marks";
import { useTicking } from "../design/ticking";
import type { TextKind } from "../design/tokens";
import { keepsCaret, opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { DetailsLine } from "../frame/item-row";
import { useStore } from "../frame/store";
import { TickButton } from "../frame/tick-button";
import { useClock } from "../household/clock";
import { isSame, useHousehold, useRead, useView } from "../household/household-context";
import { type DatedFacts, type ItemFacts, itemFacts } from "../household/item-facts";
import type { Writer } from "../sync/sync";
import type { At } from "./editor";
import { useEditor, useOn } from "./editor-context";
import type { Paper } from "./paper";
import { OpenArrow, useRowParts, WriterChip } from "./row-pieces";
import { kindName } from "./slash";
import { TypingField } from "./typing-field";
import { type NameOf, piecesOf, shownCaret, shownIn } from "./words";
import { type OtherCaret, WrittenWords } from "./written-words";

/** What a row is given of the page it's on: where it is, and what it's counted as among numbers. */
export type RowProps = {
  paper: Paper;
  id: string;
  parentId: string;
  number: number | null;
  /** The only row there is, which says that anything can be written. */
  alone: boolean;
  /** What tells the row from others of the same item on the page. */
  place?: string;
};

type LineFacts = { kind: LineKind; text: string };

/** A row of a page: a line of words, or an item. Its words can be typed in where they are. */
export const Row = memo(function Row({ paper, id, parentId, number, alone, place = id }: RowProps) {
  const clock = useClock();
  const item = useView((view) => {
    const found = view.item(id);
    return found ? itemFacts(view, found, { clock, since: paper.since }) : null;
  });
  const line = useView((view): LineFacts | null => {
    const found = view.rows.line.get(id);
    return found ? { kind: found.kind, text: found.text } : null;
  });
  const writer = useRead(useHousehold().writers, (writers) => writers.get(id) ?? null);
  const at = { paper, id, parentId, isTitle: false };
  const isInner = parentId !== paper.id;
  if (item) return <ItemOf at={at} item={item} writer={writer} place={place} isInner={isInner} />;
  if (!line) return null;
  if (!holdsWords(line)) return <UnknownLine {...line} />;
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
  const { id, parentId, place } = item;
  const writer = useRead(useHousehold().writers, (writers) => writers.get(id) ?? null);
  const at = { paper, id, parentId, isTitle: false };
  return <ItemOf at={at} item={item} writer={writer} place={place} isInner={false} />;
}, isSame);

function ItemOf({
  at,
  item,
  writer,
  place,
  isInner,
}: {
  at: At;
  item: ItemFacts;
  writer: Writer | null;
  place: string;
  isInner: boolean;
}) {
  const { paper, id } = at;
  const editor = useEditor();
  const household = useHousehold();
  const { places, prepare } = useFrame();
  const styles = useStyles();
  const on = useOn(id);
  const unfolded = useRead(paper.unfolded, (all) => all.has(place));
  const isListed = paper.day !== null;
  const isTypingHere = useRead(editor.on, (now) => now?.paper === paper);
  const isTyping = isListed ? on !== null : isTypingHere;
  const isOnline = useStore(household.connection.online);
  const canWrite =
    isTyping && (writer === null || on !== null) && (isOnline || editor.canWrite(id));
  const pen = item.tickedBy === null ? null : household.penOf(item.tickedBy);
  const ticking = useTicking(pen !== null);
  const parts = useRowParts(id, place);
  const name = on?.text ?? writer?.typed?.text ?? item.name;
  const spoken = name || "No name";
  const way = isListed ? "link" : "row";
  const open = () => {
    if (isTyping && !canWrite) editor.sayWhyNot(id);
    else places.open(id, way, place);
  };
  const folds = item.inside === "tasks" && !isInner;
  const opens = on !== null && name !== "";
  const hint = item.task ? "What needs doing?" : "What is it?";
  return (
    <View ref={parts.row} style={[isInner && styles.inner, writer !== null && styles.written]}>
      <View style={styles.item}>
        <ItemMark
          ref={parts.mark}
          mark={item.mark}
          hue={item.hue}
          ticking={ticking.motion}
          {...(pen ? { tickedBy: pen } : {})}
        />
        <View style={[styles.words, folds && opens && styles.besideArrow]}>
          <View>
            <View aria-hidden={canWrite || undefined} style={styles.drawn}>
              <ItemName
                ref={parts.name}
                name={name}
                kind="item"
                ticking={ticking}
                {...(on ? { nameless: hint } : {})}
                {...(pen ? { tickedBy: pen } : {})}
              />
            </View>
            {canWrite ? (
              <TypingField at={at} shown={name} kind="item" label={item.task ? "Task" : "Name"} />
            ) : null}
          </View>
          <DetailsLine {...item.details} />
        </View>
        {item.amount ? <Money two={{ now: item.amount, was: null }} kind="amount" /> : null}
        {folds ? (
          <View style={styles.foldPlace} />
        ) : item.inside === "nothing" ? null : (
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
          {...opensWithEnter(open)}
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
      {opens ? <OpenArrow name={spoken} beside={folds} /> : null}
      <WriterChip writer={writer} />
    </View>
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
  const { paper, id, parentId } = at;
  const editor = useEditor();
  const household = useHousehold();
  const styles = useStyles();
  const on = useOn(id);
  const isOnline = useStore(household.connection.online);
  const nameOf = useNamesIn(line.text);
  const canWrite = (writer === null || on !== null) && (isOnline || editor.canWrite(id));
  const parts = useRowParts(id);
  const kind = textKinds[line.kind] ?? "text";
  const typed = on ? null : (writer?.typed ?? null);
  const pieces = on ? editor.piecesOn(on) : piecesOf(typed?.text ?? line.text, nameOf);
  const words = shownIn(pieces);
  const caret: OtherCaret | null =
    typed && writer
      ? {
          at: shownCaret(typed.text, typed.caret, nameOf),
          pen: household.penOf(writer.memberId),
        }
      : null;
  const opensLinks = on === null;
  const isPlain = line.kind === LineKind.TEXT;
  const hint =
    isPlain && alone ? "Write anything here" : isPlain && on && hasMouse() ? moreHint : "";
  const top = {
    heading: styles.headingTop,
    smallHeading: styles.smallHeadingTop,
    text: styles.textTop,
  }[kind as "heading" | "smallHeading" | "text"];
  const isHeading = kind !== "text";
  return (
    <View
      ref={parts.row}
      style={[parentId !== paper.id && styles.inner, writer !== null && styles.written]}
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
          <View
            ref={parts.name}
            aria-hidden={
              (canWrite && !(opensLinks && pieces.some(({ whole }) => whole))) || undefined
            }
            style={styles.drawn}
          >
            <WrittenWords
              pieces={pieces}
              kind={kind}
              hint={hint}
              caret={caret}
              linksOpen={opensLinks}
            />
          </View>
          {canWrite ? (
            <TypingField at={at} shown={words} kind={kind} label={kindName(line.kind as RowKind)} />
          ) : (
            <Pressable
              aria-label="Why this can’t change now"
              role="button"
              onPress={() => editor.sayWhyNot(id)}
              style={StyleSheet.absoluteFill}
            />
          )}
        </View>
      </View>
      {on && words !== "" && !paper.onlyWords ? (
        <OpenArrow name={words} beside={false} at={top} />
      ) : null}
      <WriterChip writer={writer} />
    </View>
  );
}

function useNamesIn(text: string): NameOf {
  const { nameOf } = useEditor();
  useView(() => itemsLinkedIn(text).map(nameOf));
  return nameOf;
}

const moreHint = "Write, or / for more";

function UnknownLine({ kind, text }: LineFacts) {
  const styles = useStyles();
  const nameOf = useNamesIn(text);
  const says =
    kind === LineKind.PICTURE
      ? "A picture, which Foyer can’t show here yet"
      : "Something this Foyer is too old to show";
  return (
    <View style={styles.unknown}>
      <Words kind="text" tone="label">
        {says}
      </Words>
      {text === "" ? null : <WrittenWords pieces={piecesOf(text, nameOf)} kind="text" linksOpen />}
    </View>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  inner: { paddingLeft: grow(34) },
  written: { paddingRight: grow(30) },
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.mark,
    paddingVertical: spacing.row,
    paddingHorizontal: spacing.page,
  },
  words: { flex: 1, minWidth: 0 },
  besideArrow: { paddingRight: grow(22) },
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
    height: grow(40),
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
}));
