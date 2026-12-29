import type { ReactNode, Ref } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { stylesFrom } from "./design";
import { useMotionTo } from "./motion";
import { track } from "./moved-look";
import { MovedView } from "./moved-view";
import { paces } from "./tokens";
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
  /** Each choice, and what it says. One that `isAimed` has something held over it, which chooses it
   *  in a moment. */
  choices: readonly {
    choice: Choice;
    says: string;
    isAimed?: boolean;
    view?: Ref<HostInstance>;
  }[];
  chosen: Choice;
  /** Whether there's little room for it. */
  isSnug?: boolean;
  onChoose: (choice: Choice) => void;
}) {
  const styles = useStyles();
  return (
    <View role="group" aria-label={name} style={styles.choices}>
      {choices.map(({ choice, says, isAimed = false, view }) => (
        <Aimed key={choice} isAimed={isAimed}>
          <Pressable
            ref={view}
            role="button"
            aria-pressed={choice === chosen}
            onPress={() => onChoose(choice)}
            style={[
              styles.choice,
              isSnug && styles.snug,
              choice === chosen && styles.chosen,
              isAimed && styles.aimed,
            ]}
          >
            <Words kind="button" tone={isAimed ? "onInk" : "ink"} numberOfLines={1}>
              {says}
            </Words>
          </Pressable>
        </Aimed>
      ))}
    </View>
  );
}

const grows = { scale: track(1, 1.08) };

function Aimed({ isAimed, children }: { isAimed: boolean; children: ReactNode }) {
  const styles = useStyles();
  return (
    <MovedView
      motion={useMotionTo(isAimed ? 1 : 0, paces.small)}
      look={grows}
      style={styles.shrinks}
    >
      {children}
    </MovedView>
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
  shrinks: { flexShrink: 1 },
  choice: {
    height: sizes.choice,
    justifyContent: "center",
    paddingHorizontal: spacing.edge,
    borderRadius: radii.button,
    borderWidth: lines.hair,
    borderColor: "transparent",
  },
  snug: { paddingHorizontal: spacing.row },
  chosen: { borderColor: colours.edge, backgroundColor: colours.card },
  aimed: { borderColor: colours.ink, backgroundColor: colours.ink },
}));
