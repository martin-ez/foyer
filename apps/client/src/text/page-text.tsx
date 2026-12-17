import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { feel } from "../design/motion";
import {
  blockLooks,
  colours,
  families,
  lines,
  pageText,
  radii,
  sizes,
  someoneWriting,
  spacing,
} from "../design/tokens";
import { usePageScale, useSheetScale } from "../page/page-scale";
import type { Point } from "../page/sheet-camera";
import { useStickerDrag } from "../page/sticker-drag";
import { memberColour } from "../people/members";
import { useKeepFocus } from "./keep-focus";
import { useKeepPointer } from "./keep-pointer";
import { blockKindOf } from "./line-blocks";
import { LineEditor, type LineLooks } from "./line-editor";
import type { TextEditing } from "./text-editing";
import { groupMovedTo, groupWidthWithin } from "./text-groups";
import type { LaidOutBlock, ShownGroup } from "./text-layout";
import { lineHeightOf, wordsDropOf } from "./text-rows";
import { WriterMark } from "./writer-mark";

/** The views over a page's text, in its own points, for a `PageSheet` to hold: one over what shows
 *  of each group in its box, which a screen reader reads and which is tapped to edit it or dragged
 *  to move it, the editor over the group edited, and who else writes where. Skia draws the text. */
export function PageText({
  groups,
  editing,
  onDragging,
  levelOf = () => 0,
  top = 1,
  bare = false,
}: {
  groups: readonly ShownGroup[];
  editing: TextEditing;
  /** Called as a group is dragged, with how far, and with null once it's let go. */
  onDragging: (moving: { groupId: string; by: Point } | null) => void;
  /** The level a group stacks at, as its `zIndex`, by default the page's bottom. */
  levelOf?: (groupId: string) => number;
  /** The level above everything on the page, where the editor lies. */
  top?: number;
  /** Whether the editor shows only the words and the caret, with no outline or placeholder, as on
   *  a page typed on wherever it's tapped. */
  bare?: boolean;
}) {
  const { waiting } = editing;
  const edited =
    groups.find(({ group }) => group.id === editing.groupId) ??
    (waiting ? { ...waiting, height: 0, blocks: [], text: "" } : undefined);
  return (
    <>
      {groups
        .filter(({ group }) => group.id !== editing.groupId)
        .map((laidOut) => (
          <TextTarget
            key={laidOut.group.id}
            laidOut={laidOut}
            level={levelOf(laidOut.group.id)}
            editing={editing}
            onDragging={onDragging}
          />
        ))}
      {groups
        .filter(({ group }) => group.id !== editing.groupId)
        .flatMap((laidOut) => heldMarks(laidOut, editing, levelOf(laidOut.group.id)))}
      {edited ? <TextEditor laidOut={edited} editing={editing} level={top} bare={bare} /> : null}
    </>
  );
}

function heldMarks({ group, blocks, box }: ShownGroup, editing: TextEditing, level: number) {
  const { writers, carets } = editing;
  return blocks.flatMap((block) => {
    const memberId = writers.byLine.get(block.id);
    const top = group.y + block.top;
    if (memberId === undefined || top >= box.height) return [];
    const caret = carets.get(block.id);
    const at = caret === undefined ? null : caretIn(block, caret);
    return [
      <View
        key={block.id}
        style={[
          styles.held,
          {
            left: box.x + group.x + block.left,
            top: box.y + top,
            width: Math.max(Math.min(block.width, box.width - group.x - block.left), 0),
            height: Math.min(block.height, box.height - top),
            zIndex: level,
          },
        ]}
      >
        <WriterMark memberId={memberId} writers={writers} />
        {at ? (
          <View
            style={[
              styles.caret,
              {
                left: at.x,
                top: block.drop + at.y,
                height: at.height,
                backgroundColor: memberColour(memberId, writers.members),
              },
            ]}
          />
        ) : null}
      </View>,
    ];
  });
}

/** Where a caret lies in a laid-out block, after its first `words` characters, from the block's
 *  top-left corner, less its drop. */
function caretIn(
  block: LaidOutBlock,
  words: number,
): { x: number; y: number; height: number } | null {
  const rects = words > 0 ? block.paragraph.getRectsForRange(0, words) : [];
  const last = rects.at(-1);
  if (last) return { x: last.x + last.width, y: last.y, height: last.height };
  const [line] = block.paragraph.getLineMetrics();
  return line ? { x: 0, y: 0, height: line.height } : null;
}

function TextTarget({
  laidOut,
  level,
  editing,
  onDragging,
}: {
  laidOut: ShownGroup;
  level: number;
  editing: TextEditing;
  onDragging: (moving: { groupId: string; by: Point } | null) => void;
}) {
  const { group, height, text, box } = laidOut;
  const to = (by: Point, landed: boolean): Point =>
    groupMovedTo(group, by, box, landed && editing.onGuides);
  const drag = useStickerDrag(
    {
      dragged: (by) => {
        const at = to(by, false);
        onDragging({ groupId: group.id, by: { x: at.x - group.x, y: at.y - group.y } });
      },
      dropped: (by) => {
        onDragging(null);
        editing.move(group.id, to(by, true));
      },
      tapped: () => {
        onDragging(null);
        editing.edit(group.id);
      },
      cancelled: () => onDragging(null),
    },
    editing.editable,
  );
  const cut = group.y + height > box.height;
  return (
    <View
      {...drag}
      accessible
      accessibilityRole="button"
      accessibilityLabel={cut ? `${text} (cut off at the bottom of the page)` : text}
      accessibilityHint="Edits this text"
      aria-disabled={!editing.editable}
      style={[
        styles.target,
        {
          left: box.x + group.x,
          top: box.y + group.y,
          width: Math.min(group.width, box.width - group.x),
          height: Math.max(Math.min(height, box.height - group.y), 4),
          zIndex: level,
        },
      ]}
    />
  );
}

function TextEditor({
  laidOut,
  editing,
  level,
  bare,
}: {
  laidOut: ShownGroup;
  editing: TextEditing;
  level: number;
  bare: boolean;
}) {
  const { group, box } = laidOut;
  const [widening, setWidening] = useState<number | null>(null);
  const keep = useKeepPointer();
  const keepFocus = useKeepFocus();
  const widthBy = (by: number) => groupWidthWithin(group, group.width + by, box, editing.onGuides);
  const width = widening === null ? group.width : widthBy(widening);
  const resize = useStickerDrag(
    {
      dragged: ({ x }) => {
        if (editing.onGuides && widthBy(x) !== width) feel("step");
        setWidening(x);
      },
      dropped: ({ x }) => {
        setWidening(null);
        editing.resize(group.width + x);
      },
      tapped: () => setWidening(null),
      cancelled: () => setWidening(null),
    },
    true,
  );
  const scale = usePageScale();
  const toolScale = useSheetScale();
  return (
    <View
      {...keep}
      style={[
        styles.editor,
        bare ? null : styles.outlined,
        {
          left: box.x + group.x,
          top: box.y + group.y,
          width,
          zIndex: level,
        },
      ]}
    >
      <LineEditor
        typing={editing.typing}
        looks={pageLooks}
        editable={editing.editable}
        scale={scale}
        toolScale={toolScale}
        placeholder={bare ? undefined : "Type here"}
        writers={editing.writers}
        live={editing.live}
      />
      <View {...keepFocus} style={styles.handle}>
        <View
          {...resize}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Width of the text"
          style={styles.fill}
        />
      </View>
    </View>
  );
}

const pageLooks: LineLooks = {
  of: (kind) => {
    const block = blockKindOf(kind);
    const { size, bold } = blockLooks[block];
    return { size, lineHeight: lineHeightOf(block), bold, above: 0, drop: wordsDropOf(block) };
  },
  colour: pageText.colour,
  family: families.typed,
  step: pageText.indentStep,
  marker: pageText.markerWidth,
  ring: sizes.mark.small,
};

const styles = StyleSheet.create({
  target: { position: "absolute", pointerEvents: "auto" },
  held: { position: "absolute", pointerEvents: "none" },
  caret: { position: "absolute", width: someoneWriting.caret },
  editor: { position: "absolute", pointerEvents: "auto", userSelect: "text" },
  outlined: { outlineColor: colours.faint, outlineStyle: "dashed", outlineWidth: lines.hairline },
  fill: { flex: 1, pointerEvents: "auto" },
  handle: {
    position: "absolute",
    top: 0,
    right: spacing.extraSmall - sizes.mark.small,
    bottom: 0,
    width: sizes.mark.small,
    backgroundColor: colours.rule,
    borderRadius: radii.sticker,
    pointerEvents: "auto",
  },
});
