import { Pressable, StyleSheet, Text, View } from "react-native";
import { Picture } from "../design/pictures";
import { text, textState } from "../design/styles";
import {
  boxShadow,
  cards,
  colours,
  depth,
  lines,
  pressedSink,
  radii,
  sheetEdges,
  sizes,
  spacing,
} from "../design/tokens";
import { describeNotebook } from "./notes";

/** The line above a space's list, on a phone, that opens its notebook, named `name`: its cover in
 *  the space's `cover` colour, or for the Inbox, whose `cover` is null, a pad, and how many notes
 *  it holds and which changed today. */
export function NotebookLine({
  name,
  cover,
  summary,
  onOpen,
}: {
  name: string;
  cover: string | null;
  summary: { notes: number; changedToday: string | null };
  onOpen: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open the ${name} notebook`}
      accessibilityHint={describeNotebook(summary)}
      onPress={onOpen}
      style={({ pressed }) => [styles.line, pressed ? styles.pressed : null]}
    >
      {cover === null ? <Pad /> : <View style={[styles.cover, { backgroundColor: cover }]} />}
      <View style={styles.words}>
        <Text style={[text.entry, textState.chosen]}>Notebook</Text>
        <Text style={text.detail}>{describeNotebook(summary)}</Text>
      </View>
      <Picture picture="next" size={sizes.icon.small} colour={colours.strong} />
    </Pressable>
  );
}

const padLines = Math.floor(
  (sizes.notebookCover.height - sizes.notebookPad.binding) / sizes.notebookPad.line,
);

/** The Inbox's pad, as the Inbox's card draws it: its binding across its top, over ruled lines. */
function Pad() {
  return (
    <View style={styles.pad}>
      <View style={styles.binding} />
      {Array.from({ length: padLines }, (_, line) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a pad's lines never move.
        <View key={line} style={styles.ruled} />
      ))}
    </View>
  );
}

const edges = [...sheetEdges(sizes.notebookCover.sheets, { x: 1, y: 1 }), ...depth.stuck];

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
    paddingVertical: spacing.medium,
    paddingLeft: spacing.medium,
    paddingRight: spacing.extraSmall,
    backgroundColor: colours.shade,
    borderColor: colours.rule,
    borderWidth: lines.hairline,
    borderRadius: radii.sticker,
  },
  pressed: { transform: [{ translateY: pressedSink }] },
  cover: {
    width: sizes.notebookCover.width,
    height: sizes.notebookCover.height,
    borderTopLeftRadius: radii.page,
    borderBottomLeftRadius: radii.page,
    borderTopRightRadius: radii.cover,
    borderBottomRightRadius: radii.cover,
    boxShadow: boxShadow([
      {
        x: sizes.notebookCover.spine,
        y: 0,
        blur: 0,
        colour: cards.space.spineShadow,
        inset: true,
      },
      ...edges,
    ]),
  },
  pad: {
    width: sizes.notebookCover.width,
    height: sizes.notebookCover.height,
    borderRadius: radii.page,
    backgroundColor: colours.sticker,
    boxShadow: boxShadow(edges),
  },
  binding: {
    height: sizes.notebookPad.binding,
    backgroundColor: colours.binding,
    borderTopLeftRadius: radii.page,
    borderTopRightRadius: radii.page,
  },
  ruled: {
    height: sizes.notebookPad.line,
    borderBottomWidth: lines.hairline,
    borderBottomColor: colours.guide,
  },
  words: { flex: 1 },
});
