import { StyleSheet, Text, type TextStyle, View } from "react-native";
import { sizes, someoneWriting, spacing } from "../design/tokens";
import { Chip } from "../people/chip";
import { memberColour } from "../people/members";
import { useTextLines } from "../tasks/text-lines";
import type { Line } from "./lines";

/** Who else is writing in which lines of a place, by line, and the household's members, who mark
 *  them. */
export type Writers = {
  readonly byLine: ReadonlyMap<string, string>;
  readonly members: readonly { id: string; name: string }[];
};

/** Nobody else writing anywhere. */
export const noWriters: Writers = { byLine: new Map(), members: [] };

/** A line as someone else is typing it, before it's saved: `line` with what they typed, and their
 *  caret, at `caret` in its text. */
export type LiveTyping = { readonly line: Line; readonly caret: number };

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

/** Someone else's caret in a line they type in, in their colour, after the first `at` characters
 *  of `text` set in `look`, laid over the words from their top-left corner. */
export function WriterCaret({
  text,
  at,
  memberId,
  writers,
  look,
  height,
}: {
  text: string;
  at: number;
  memberId: string;
  writers: Writers;
  look: TextStyle;
  height: number;
}) {
  const before = text.slice(0, at);
  const { lines, props } = useTextLines(true, before);
  const last = lines.at(-1);
  return (
    <View aria-hidden style={styles.over}>
      <Text {...props} style={[look, styles.unseen]}>
        {before}
      </Text>
      <View
        style={[
          styles.caret,
          {
            left: last ? last.x + last.width : 0,
            top: last?.y ?? 0,
            height: last?.height ?? height,
            backgroundColor: memberColour(memberId, writers.members),
          },
        ]}
      />
    </View>
  );
}

const chipWidth = sizes.person.chip.width;

const styles = StyleSheet.create({
  mark: { position: "absolute", inset: 0, justifyContent: "center", pointerEvents: "none" },
  wash: { position: "absolute", inset: 0, opacity: someoneWriting.wash },
  chip: { width: chipWidth, marginLeft: -(chipWidth + spacing.extraSmall) },
  over: { position: "absolute", left: 0, top: 0, right: 0, pointerEvents: "none" },
  unseen: { opacity: 0 },
  caret: { position: "absolute", width: someoneWriting.caret },
});
