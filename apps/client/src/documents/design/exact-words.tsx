import { View } from "react-native";
import { stylesFrom } from "./design";
import { Words } from "./words";

/** Something to copy letter for letter, such as a key, in a box of its own, or a short `line` of it,
 *  such as a command, in a box as wide as it is. `name` says what it is to screen readers. */
export function ExactWords({
  name,
  words,
  line = false,
}: {
  name: string;
  words: string;
  line?: boolean;
}) {
  const styles = useStyles();
  return (
    <View role="group" aria-label={name} style={[styles.box, line && styles.line]}>
      <Words kind="exact" selectable style={line ? styles.lineWords : styles.words}>
        {words}
      </Words>
    </View>
  );
}

const useStyles = stylesFrom(({ colours, lines, radii, spacing }) => ({
  box: {
    paddingVertical: spacing.edge,
    paddingHorizontal: spacing.heading,
    borderRadius: radii.exact,
    borderWidth: lines.hair,
    borderColor: colours.edge,
    backgroundColor: colours.card,
  },
  line: {
    alignSelf: "flex-start",
    paddingVertical: spacing.close,
    paddingHorizontal: spacing.mark,
    borderRadius: radii.exactLine,
  },
  words: { wordBreak: "break-all" } as object,
  lineWords: { overflowWrap: "anywhere" } as object,
}));
