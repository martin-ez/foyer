import type { ReactNode, Ref } from "react";
import { type HostInstance, Pressable, type StyleProp, type ViewStyle } from "react-native";
import { stylesFrom } from "./design";
import { Words } from "./words";

/** A button that says what it does in words, as wide as what it's in makes it. The `main` one is
 *  filled, and there's one at most in a view. */
export function Button({
  title,
  main = false,
  onPress,
}: {
  title: string;
  main?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, main && styles.main, pressed && styles.pressed]}
    >
      <Words kind="button" tone={main ? "onInk" : "ink"}>
        {title}
      </Words>
    </Pressable>
  );
}

/** A button that shows a picture instead of words, which `label` says to screen readers. It's as
 *  large as a finger needs, whatever the picture's size. */
export function PictureButton({
  label,
  onPress,
  style,
  children,
  ref,
  ...rest
}: {
  label: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  ref?: Ref<HostInstance>;
  "aria-expanded"?: boolean;
}) {
  const styles = useStyles();
  return (
    <Pressable
      ref={ref}
      role="button"
      aria-label={label}
      onPress={onPress}
      style={({ pressed }) => [styles.picture, style, pressed && styles.pressed]}
      {...rest}
    >
      {children}
    </Pressable>
  );
}

const useStyles = stylesFrom(({ colours, lines, radii, sizes, spacing }) => ({
  button: {
    minHeight: sizes.touch,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.page,
    borderRadius: radii.button,
    borderWidth: lines.hair,
    borderColor: colours.edge,
    backgroundColor: colours.card,
  },
  main: { borderColor: colours.ink, backgroundColor: colours.ink },
  picture: {
    minWidth: sizes.touch,
    height: sizes.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: 0.6 },
}));
