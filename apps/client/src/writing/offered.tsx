import { type ReactNode, useEffect, useRef } from "react";
import { type HostInstance, Pressable, type StyleProp, type ViewStyle } from "react-native";
import { stylesFrom } from "../design/design";
import { elementOf } from "../design/moved-view";
import { keepsCaret } from "../design/views";

/** One of what a list over the toolbar offers for the line someone types. Return takes the one in
 *  the light, which stays in sight where the list scrolls. */
export function Offered({
  isLit,
  onPress,
  style,
  children,
}: {
  isLit: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const styles = useStyles();
  const choice = useRef<HostInstance>(null);
  useEffect(() => {
    if (isLit && choice.current) elementOf(choice.current).scrollIntoView({ block: "nearest" });
  }, [isLit]);
  return (
    <Pressable
      ref={choice}
      role="option"
      aria-selected={isLit}
      {...keepsCaret}
      onPress={onPress}
      style={[styles.choice, style, isLit && styles.lit]}
    >
      {children}
    </Pressable>
  );
}

const useStyles = stylesFrom(({ colours, grow, spacing }) => ({
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: grow(11),
    height: grow(46),
    paddingHorizontal: spacing.mark,
    borderRadius: grow(10),
  },
  lit: { backgroundColor: colours.chosen },
}));
