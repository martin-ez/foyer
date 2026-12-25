import type { ReactNode, Ref } from "react";
import { type HostInstance, Pressable, type StyleProp, type ViewStyle } from "react-native";
import { stylesFrom } from "./design";
import { Words } from "./words";

/** A button that says what it does in words. The `main` one is filled, and there's one at most in a
 *  view. A `large` one has a page to itself, a `wide` one is as wide as its page, and a `snug` one
 *  has little room beside its words, for two side by side on a card. */
export function Button({
  title,
  main = false,
  large = false,
  wide = false,
  snug = false,
  onPress,
}: {
  title: string;
  main?: boolean;
  large?: boolean;
  wide?: boolean;
  snug?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        main && styles.main,
        large && styles.large,
        wide && styles.wide,
        snug && styles.snug,
        pressed && styles.pressed,
      ]}
    >
      <Words
        kind={large ? "largeButton" : wide ? "wideButton" : "button"}
        tone={main ? "onInk" : "ink"}
        style={styles.words}
      >
        {title}
      </Words>
    </Pressable>
  );
}

/** A button in a row of a list, whose underlined words say what it does. `label` also says to screen
 *  readers what it does it to. */
export function UnderlinedButton({
  title,
  label,
  onPress,
}: {
  title: string;
  label: string;
  onPress: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={label}
      onPress={onPress}
      style={({ pressed }) => [styles.inRow, pressed && styles.pressed]}
    >
      <Words kind="button" style={styles.underlined}>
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
  large: { minHeight: sizes.largeButton, paddingHorizontal: spacing.page + spacing.close },
  wide: { minHeight: sizes.wideButton },
  snug: { paddingVertical: spacing.close, paddingHorizontal: spacing.close },
  words: { textAlign: "center" },
  picture: {
    minWidth: sizes.touch,
    height: sizes.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  inRow: {
    minWidth: sizes.touch,
    height: sizes.touch,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  underlined: { textDecorationLine: "underline", textUnderlineOffset: 3 } as object,
  pressed: { opacity: 0.6 },
}));
