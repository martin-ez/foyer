import { Pressable, View } from "react-native";
import { stylesFrom } from "./design";
import { Words } from "./words";

/** A few choices side by side, one of which is always chosen. `name` says to screen readers what
 *  they're for. */
export function Chooser<Choice extends string>({
  name,
  choices,
  chosen,
  isSnug = false,
  onChoose,
}: {
  name: string;
  choices: readonly { choice: Choice; says: string }[];
  chosen: Choice;
  /** Whether there's little room for it. */
  isSnug?: boolean;
  onChoose: (choice: Choice) => void;
}) {
  const styles = useStyles();
  return (
    <View role="group" aria-label={name} style={styles.choices}>
      {choices.map(({ choice, says }) => (
        <Pressable
          key={choice}
          role="button"
          aria-pressed={choice === chosen}
          onPress={() => onChoose(choice)}
          style={[styles.choice, isSnug && styles.snug, choice === chosen && styles.chosen]}
        >
          <Words kind="button" numberOfLines={1}>
            {says}
          </Words>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, sizes, spacing }) => ({
  choices: {
    flexDirection: "row",
    alignSelf: "flex-start",
    maxWidth: "100%",
    padding: grow(3),
    borderRadius: radii.button,
    backgroundColor: colours.choices,
  },
  choice: {
    flexShrink: 1,
    height: sizes.choice,
    justifyContent: "center",
    paddingHorizontal: spacing.edge,
    borderRadius: radii.button,
    borderWidth: lines.hair,
    borderColor: "transparent",
  },
  snug: { paddingHorizontal: spacing.row },
  chosen: { borderColor: colours.edge, backgroundColor: colours.card },
}));
