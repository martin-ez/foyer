import { holdsWords, linkAlone, type PictureValue, type RowKind } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { hasMouse } from "../design/device";
import { ItemName } from "../design/item-name";
import { ItemMark, MoreInside, UnfoldMark } from "../design/marks";
import { Picture } from "../design/picture";
import { useTicking } from "../design/ticking";
import type { TextKind } from "../design/tokens";
import { keepsCaret, opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { DetailsLine } from "../frame/item-row";
import { useStore } from "../frame/store";
import { TickButton } from "../frame/tick-button";
import { useClock } from "../household/clock";
import { useHousehold, useRead, useView } from "../household/household-context";
import { type ItemFacts, itemFacts } from "../household/item-facts";
import { pictureOf } from "../pictures/picture-of";
import { PictureRow } from "../pictures/picture-row";
import type { Writer } from "../sync/sync";
import type { At } from "./editor";
import { useEditor, useOn } from "./editor-context";
import { LineWords, useLineWords, useNamesIn } from "./line-words";
import { LinkedItem } from "./linked-item";
import type { Paper } from "./paper";
import { RowPlace, useRowParts } from "./row-place";
import { kindName } from "./slash";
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
};

type LineFacts = { kind: LineKind; text: string; picture: PictureValue | null };

/** A row of a page: a line of words, or an item. Its words can be typed in where they are. */
export const Row = memo(function Row({ paper, id, parentId, number, alone }: RowProps) {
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
  const isOn = useOn(id) !== null;
  const at = { paper, id, parentId, isTitle: false };
  if (item) return <ItemOf at={at} item={item} writer={writer} />;
  if (!line) return null;
  if (line.picture) {
    return <PictureRow at={at} picture={line.picture} text={line.text} writer={writer} />;
  }
  if (!holdsWords(line)) return <UnknownLine at={at} line={line} writer={writer} />;
  if (linked && !isOn && !writer?.typed) return <LinkOf at={at} itemId={linked} writer={writer} />;
  return <LineOf at={at} line={line} writer={writer} number={number} alone={alone} />;
});

function ItemOf({ at, item, writer }: { at: At; item: ItemFacts; writer: Writer | null }) {
  const { paper, id, parentId } = at;
  const editor = useEditor();
  const household = useHousehold();
  const { places, prepare } = useFrame();
  const styles = useStyles();
  const on = useOn(id);
  const unfolded = useRead(paper.unfolded, (all) => all.has(id));
  const isTyping = useRead(editor.on, (now) => now?.paper === paper);
  const isOnline = useStore(household.connection.online);
  const canWrite =
    isTyping && (writer === null || on !== null) && (isOnline || editor.canWrite(id));
  const pen = item.tickedBy === null ? null : household.penOf(item.tickedBy);
  const ticking = useTicking(pen !== null);
  const parts = useRowParts(id);
  const name = on?.text ?? writer?.typed?.text ?? item.name;
  const spoken = name || "No name";
  const open = () => (isTyping && !canWrite ? editor.sayWhyNot(id) : places.open(id, "row"));
  const folds = item.inside === "tasks" && parentId === paper.id;
  const opens = on !== null && name !== "";
  const hint = item.task ? "What needs doing?" : "What is it?";
  return (
    <RowPlace at={at} parts={parts} writer={writer}>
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
          onPressIn={isTyping ? undefined : () => prepare(id, "row")}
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
      ) : (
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
          onPress={() => paper.turn(id)}
          style={styles.fold}
        >
          <UnfoldMark unfolded={unfolded} />
        </Pressable>
      ) : null}
      {opens ? <OpenArrow name={spoken} beside={folds} /> : null}
    </RowPlace>
  );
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
  const styles = useStyles();
  const parts = useRowParts(at.id);
  const now = useLineWords(at, line.text, writer, parts);
  const { on, words } = now;
  const kind = textKinds[line.kind] ?? "text";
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
    <RowPlace
      at={at}
      parts={parts}
      writer={writer}
      style={now.canWrite && styles.writable}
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
            label={kindName(line.kind as RowKind)}
          />
        </View>
      </View>
      {on && words !== "" ? <OpenArrow name={words} beside={false} at={top} /> : null}
      {on && isPlain && words === "" ? <AddPicture /> : null}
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

function OpenArrow({
  name,
  beside,
  at,
}: {
  name: string;
  beside: boolean;
  at?: { paddingTop: number };
}) {
  const editor = useEditor();
  const { grow } = useDesign();
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={`Open ${name}`}
      {...keepsCaret}
      onPress={() => editor.open()}
      style={[
        styles.arrow,
        hasMouse() && styles.narrowArrow,
        beside && styles.arrowBeside,
        at && { top: at.paddingTop - grow(7) },
      ]}
    >
      <Picture icon="open" size={16} line="strong" tone="faint" />
    </Pressable>
  );
}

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
  arrow: {
    position: "absolute",
    zIndex: 2,
    right: 0,
    top: 0,
    width: grow(40),
    height: grow(40),
    alignItems: "flex-end",
    justifyContent: "center",
    paddingRight: grow(3),
  },
  narrowArrow: { width: grow(26) },
  arrowBeside: { right: grow(36) },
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
