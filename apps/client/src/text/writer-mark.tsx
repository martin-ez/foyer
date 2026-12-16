import { StyleSheet, View } from "react-native";
import { sizes, someoneWriting, spacing } from "../design/tokens";
import { Chip } from "../people/chip";
import { memberColour } from "../people/members";

/** Who else is writing in which lines of a place, by line, and the household's members, who mark
 *  them. */
export type Writers = {
  readonly byLine: ReadonlyMap<string, string>;
  readonly members: readonly { id: string; name: string }[];
};

/** Nobody else writing anywhere. */
export const noWriters: Writers = { byLine: new Map(), members: [] };

/** Someone else writing in a line, laid over it: a wash of their colour, and their chip in the
 *  margin before it, which screen readers hear as who is writing there. */
export function WriterMark({ memberId, writers }: { memberId: string; writers: Writers }) {
  const { members } = writers;
  const name = members.find(({ id }) => id === memberId)?.name || "Someone";
  return (
    <View style={styles.mark}>
      <View style={[styles.wash, { backgroundColor: memberColour(memberId, members) }]} />
      <View accessible accessibilityLabel={`${name} is writing here`} style={styles.chip}>
        <Chip memberId={memberId} members={members} />
      </View>
    </View>
  );
}

const chipWidth = sizes.person.chip.width;

const styles = StyleSheet.create({
  mark: { position: "absolute", inset: 0, justifyContent: "center", pointerEvents: "none" },
  wash: { position: "absolute", inset: 0, opacity: someoneWriting.wash },
  chip: { width: chipWidth, marginLeft: -(chipWidth + spacing.extraSmall) },
});
