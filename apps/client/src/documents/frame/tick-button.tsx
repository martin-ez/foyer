import { Pressable, type StyleProp, type ViewStyle } from "react-native";
import { stylesFrom } from "../design/design";

/** The part of an item's mark that ticks it, as large as a finger needs, lying over the mark. */
export function TickButton({
  name,
  ticked,
  onPress,
  style,
}: {
  name: string;
  ticked: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={`${ticked ? "Untick" : "Tick"} ${name}`}
      onPress={onPress}
      style={[styles.tick, style]}
    />
  );
}

const useStyles = stylesFrom(({ radii, sizes }) => ({
  tick: {
    position: "absolute",
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radii.button,
  },
}));
