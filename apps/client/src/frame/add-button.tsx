import { useSyncExternalStore } from "react";
import { Pressable } from "react-native";
import { stylesFrom } from "../design/design";
import { Picture } from "../design/picture";
import { inertWhen, unseen } from "../design/views";
import { covered } from "./covered";
import { fingerHolds } from "./finger";

/** The button that adds something, which stays where it is as pages move under it. It's out of the
 *  way while a finger holds a row, or something covers the screen's bottom, such as the keyboard. */
export function AddButton({ shown, onPress }: { shown: boolean; onPress: () => void }) {
  const holdsRow = useSyncExternalStore(fingerHolds.follow, () => fingerHolds.get() === "row");
  const isCovered = useSyncExternalStore(covered.follow, () => covered.get() > 0);
  const isShown = shown && !holdsRow && !isCovered;
  const styles = useStyles();
  return (
    <Pressable
      {...inertWhen(!isShown)}
      role="button"
      aria-label="Add something"
      onPress={onPress}
      style={({ pressed }) => [styles.add, pressed && styles.pressed, !isShown && unseen]}
    >
      <Picture icon="add" line="strong" tone="onInk" />
    </Pressable>
  );
}

const useStyles = stylesFrom(({ colours, edges, grow, sizes, spacing }) => ({
  add: {
    position: "absolute",
    right: spacing.page,
    bottom: edges.bottom,
    width: sizes.add,
    height: sizes.add,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: sizes.add,
    backgroundColor: colours.ink,
    boxShadow: `0 ${grow(3)}px ${grow(10)}px ${colours.shadow}`,
  },
  pressed: { transform: [{ scale: 0.96 }] },
}));
