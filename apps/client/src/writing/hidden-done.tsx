import { Pressable } from "react-native";
import { stylesFrom } from "../design/design";
import { Dotted } from "../design/dotted";
import { Words } from "../design/words";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { useView } from "../household/household-context";
import { useEditor } from "./editor-context";
import type { Paper } from "./paper";

/** How many done tasks a space hides, under the rows of its page, when it hides some. A tap shows
 *  them where they were, or hides them again, to whoever taps it and nobody else. */
export function HiddenDone({ paper }: { paper: Paper }) {
  const editor = useEditor();
  const styles = useStyles();
  useClock();
  useStore(paper.putAwayAt);
  const looks = useStore(paper.looksAtDone);
  const count = useView((view) => paper.hiddenDone(view));
  if (count === 0) return null;
  return (
    <Pressable
      role="button"
      aria-expanded={looks}
      onPress={() => editor.lookAtDone(paper, !looks)}
      style={styles.line}
    >
      <Dotted kind="facts">
        {looks ? `${count} done` : `${count} done, hidden`}
        <Words kind="facts" style={styles.does}>
          {looks ? "Hide" : "Show"}
        </Words>
      </Dotted>
    </Pressable>
  );
}

const useStyles = stylesFrom(({ colours, sizes, spacing }) => ({
  line: {
    alignSelf: "flex-start",
    minHeight: sizes.touch,
    justifyContent: "center",
    paddingHorizontal: spacing.page,
    userSelect: "none",
  } as object,
  does: {
    textDecorationLine: "underline",
    textDecorationColor: colours.underline,
    textDecorationThickness: 1,
    textUnderlineOffset: 4,
  } as object,
}));
