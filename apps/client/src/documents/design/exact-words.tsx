import { View } from "react-native";
import { stylesFrom } from "./design";
import { Words } from "./words";

/** Something to copy letter for letter, such as a key, in a box of its own. `name` says what it is
 *  to screen readers. */
export function ExactWords({ name, words }: { name: string; words: string }) {
  const styles = useStyles();
  return (
    <View role="group" aria-label={name} style={styles.box}>
      <Words kind="exact" selectable style={styles.words}>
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
  words: { wordBreak: "break-all" } as object,
}));
