import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { text, textState, useLayout } from "./styles";
import { boxShadow, colours, depth, lines, pressedSink, radii, sizes, spacing } from "./tokens";

/** How a button looks: ink, filled dark, for the one thing to do where people look, and pencil,
 *  outlined, for every other choice. */
export type ButtonLook = "ink" | "pencil";

/** What a round button shows in place of words. */
export type ButtonPicture = "add" | "close";

/** A button named by its title: ink for the one thing to do where people look, such as Move it,
 *  and pencil, the default, for every other choice, such as Put it back. */
export function Button({
  title,
  look = "pencil",
  accessibilityLabel,
  disabled = false,
  onPress,
}: {
  title: string;
  look?: ButtonLook;
  accessibilityLabel?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      aria-disabled={disabled}
      disabled={disabled}
      focusable={!disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.words, ...looksFor(look, pressed, disabled)]}
    >
      <Text
        style={[
          text.message,
          look === "ink" ? textState.reversed : null,
          disabled ? textState.off : null,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

/** A round button that shows a picture in place of words, named by `label` for screen readers,
 *  such as Add a page or Close. */
export function RoundButton({
  label,
  picture,
  look = "pencil",
  disabled = false,
  onPress,
}: {
  label: string;
  picture: ButtonPicture;
  look?: ButtonLook;
  disabled?: boolean;
  onPress: () => void;
}) {
  const ink = disabled ? colours.faint : look === "ink" ? colours.sticker : colours.strong;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      focusable={!disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.round, ...looksFor(look, pressed, disabled)]}
    >
      <Picture picture={picture} length={sizes.icon.round} colour={ink} />
    </Pressable>
  );
}

/** The capture button: dark and round with a plus, larger on a wide screen, and raised off the
 *  view it sits on. `expanded` says whether what it opens is open. */
export function CaptureButton({
  label,
  expanded,
  onPress,
}: {
  label: string;
  expanded: boolean;
  onPress: () => void;
}) {
  const { wide } = useLayout();
  const size = wide ? sizes.capture.wide : sizes.capture.phone;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-expanded={expanded}
      onPress={onPress}
      style={({ pressed }) => [
        styles.capture,
        { width: size, height: size },
        pressed ? looks.ink.pressed : null,
      ]}
    >
      <Picture picture="add" length={sizes.icon.capture} colour={colours.sticker} />
    </Pressable>
  );
}

function looksFor(look: ButtonLook, pressed: boolean, disabled: boolean): (ViewStyle | null)[] {
  const looking = looks[look];
  return [looking.rest, disabled ? looking.off : pressed ? looking.pressed : null];
}

function Picture({
  picture,
  length,
  colour,
}: {
  picture: ButtonPicture;
  length: number;
  colour: string;
}) {
  const stroke = { width: length, backgroundColor: colour };
  return (
    <View
      style={[
        { width: length, height: length },
        styles.picture,
        picture === "close" ? styles.turned : null,
      ]}
    >
      <View style={[styles.stroke, stroke]} />
      <View style={[styles.stroke, stroke, styles.upright]} />
    </View>
  );
}

const pressedIn: ViewStyle = { transform: [{ translateY: pressedSink }] };

const looks = {
  ink: StyleSheet.create({
    rest: { backgroundColor: colours.black, borderColor: colours.black },
    pressed: { ...pressedIn, boxShadow: boxShadow(depth.pressed) },
    off: { backgroundColor: colours.rule, borderColor: colours.rule },
  }),
  pencil: StyleSheet.create({
    rest: { borderColor: colours.outline },
    pressed: { ...pressedIn, backgroundColor: colours.shade, borderColor: colours.faint },
    off: { borderColor: colours.rule },
  }),
};

const styles = StyleSheet.create({
  words: {
    minHeight: sizes.touchTarget,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: spacing.large,
    borderWidth: lines.stroke,
    borderRadius: radii.round,
  },
  round: {
    width: sizes.touchTarget,
    height: sizes.touchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: lines.stroke,
    borderRadius: radii.round,
  },
  capture: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.round,
    backgroundColor: colours.black,
    boxShadow: boxShadow(depth.lifted),
  },
  picture: { alignItems: "center", justifyContent: "center" },
  turned: { transform: [{ rotate: "45deg" }] },
  stroke: { position: "absolute", height: lines.stroke, borderRadius: radii.round },
  upright: { transform: [{ rotate: "90deg" }] },
});
