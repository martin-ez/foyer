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
 *  the space's `cover` colour, and how many notes it holds and which changed today. */
export function NotebookLine({
  name,
  cover,
  summary,
  onOpen,
}: {
  name: string;
  cover: string;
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
      <View style={[styles.cover, { backgroundColor: cover }]} />
      <View style={styles.words}>
        <Text style={[text.entry, textState.chosen]}>Notebook</Text>
        <Text style={text.detail}>{describeNotebook(summary)}</Text>
      </View>
      <Picture picture="next" size={sizes.icon.small} colour={colours.strong} />
    </Pressable>
  );
}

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
      ...sheetEdges(sizes.notebookCover.sheets, { x: 1, y: 1 }),
      ...depth.stuck,
    ]),
  },
  words: { flex: 1 },
});
