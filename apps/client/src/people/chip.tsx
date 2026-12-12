import { StyleSheet, Text, View } from "react-native";
import { initialStyle } from "../design/styles";
import { colours, lines, radii, sizes } from "../design/tokens";
import { initialOf, memberColour } from "./members";

/** A member's chip, where they're named: their initial on a round mark in their colour. Screen
 *  readers skip it, so their name must be said beside it. Beside a view's title, `inTitle`, it's
 *  larger, with a ring of the surface so that chips laid over each other stay apart. */
export function Chip({
  memberId,
  members,
  inTitle = false,
  marked = false,
}: {
  memberId: string;
  members: readonly { id: string; name: string }[];
  inTitle?: boolean;
  /** Adds a small red mark at its top right while something of theirs needs them, which screen
   *  readers must also be told beside it. */
  marked?: boolean;
}) {
  const name = members.find(({ id }) => id === memberId)?.name ?? "";
  const mark = inTitle ? "titleChip" : "chip";
  const width = sizes.person[mark].width;
  return (
    <View
      aria-hidden
      style={[
        styles.chip,
        { width, height: width, backgroundColor: memberColour(memberId, members) },
        inTitle ? styles.ringed : null,
      ]}
    >
      <Text style={initialStyle(mark)}>{initialOf(name)}</Text>
      {marked ? <View style={styles.mark} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { borderRadius: radii.round, alignItems: "center", justifyContent: "center" },
  ringed: { outlineWidth: lines.stroke, outlineColor: colours.surface, outlineStyle: "solid" },
  mark: {
    position: "absolute",
    top: 0,
    right: 0,
    width: sizes.chipMark,
    height: sizes.chipMark,
    borderRadius: radii.round,
    backgroundColor: colours.red,
    outlineWidth: lines.stroke,
    outlineColor: colours.surface,
    outlineStyle: "solid",
  },
});
