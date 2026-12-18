import { StyleSheet, Text } from "react-native";
import { budgetText } from "../design/tokens";

const draft = budgetText.draft;

/** A figure set inside a line of text as a draft has it: in the Pencil's blue, after the plan's
 *  figure struck through in it, `smaller` when the line asks, where the draft changes it, or alone
 *  where the draft `added` what it's of; as it is where the draft leaves it alone. */
export function DraftedFigure({
  figure,
  was,
  added = false,
  smaller = false,
}: {
  figure: string;
  was: string | null;
  added?: boolean;
  smaller?: boolean;
}) {
  if (was === null && !added) return figure;
  return (
    <Text>
      {was === null ? null : (
        <Text style={[styles.struck, smaller ? styles.smaller : null]}>{was}</Text>
      )}
      {was === null ? null : " "}
      <Text style={styles.ink}>{figure}</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  struck: {
    color: draft.struck,
    textDecorationLine: "line-through",
    textDecorationColor: draft.ink,
  },
  smaller: { fontSize: draft.smaller },
  ink: { color: draft.ink },
});
