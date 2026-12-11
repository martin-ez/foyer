import { type ReactNode, useEffect, useState } from "react";
import {
  Animated,
  Platform,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text,
  type ViewStyle,
} from "react-native";
import { moveAt } from "./motion";
import { Picture, type PictureName } from "./pictures";
import { text, textState, useLayout } from "./styles";
import {
  boxShadow,
  colours,
  depth,
  lines,
  paces,
  pressedSink,
  radii,
  sizes,
  spacing,
} from "./tokens";

/** How a button looks: ink, filled dark, for the one thing to do where people look; pencil,
 *  outlined, for every other choice; and reversed, words in paper with no outline, on something
 *  filled dark, such as Undo on the message that offers it. */
export type ButtonLook = "ink" | "pencil" | "reversed" | "paper";

/** What a round button shows in place of words. */
export type ButtonPicture = "add" | "close";

/** What a button shows before its words: a plus or a cross, or a page with a plus, to add one. */
export type WordsPicture = ButtonPicture | "addPage";

/** A button named by its title: ink for the one thing to do where people look, such as Move it,
 *  and pencil, the default, for every other choice. A `small` one, such as Today among a view's
 *  arrows, is drawn lower but tapped as any other. A `picture` goes before the title. */
export function Button({
  title,
  look = "pencil",
  small = false,
  picture,
  accessibilityLabel,
  disabled = false,
  onPress,
  onHeld,
}: {
  title: string;
  look?: ButtonLook;
  small?: boolean;
  picture?: WordsPicture;
  accessibilityLabel?: string;
  disabled?: boolean;
  onPress: () => void;
  /** Hears whether a pointer is over the button or it has the focus. */
  onHeld?: (held: boolean) => void;
}) {
  const ink = disabled
    ? colours.faint
    : look === "ink" || look === "reversed"
      ? colours.sticker
      : colours.strong;
  const pictureSize =
    picture === "add" || picture === "close" ? sizes.icon.round : sizes.icon.button;
  return (
    <Sinking
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      aria-disabled={disabled}
      disabled={disabled}
      focusable={!disabled}
      hitSlop={small ? (sizes.touchTarget - sizes.smallButton) / 2 : undefined}
      onPress={onPress}
      onHoverIn={onHeld && (() => onHeld(true))}
      onHoverOut={onHeld && (() => onHeld(false))}
      onFocus={onHeld && (() => onHeld(true))}
      onBlur={onHeld && (() => onHeld(false))}
      look={(pressed) => [
        styles.words,
        small ? styles.small : null,
        picture ? styles.withPicture : null,
        ...looksFor(look, pressed, disabled),
      ]}
    >
      {picture ? <Picture picture={picture} size={pictureSize} colour={ink} /> : null}
      <Text
        style={[
          small ? text.smallButton : text.button,
          look === "pencil" ? null : textState.reversed,
          look === "reversed" ? textState.chosen : null,
          disabled ? textState.off : null,
        ]}
      >
        {title}
      </Text>
    </Sinking>
  );
}

/** A round button that shows a picture in place of words, named by `label` for screen readers,
 *  such as Add a page or Close: `paper` lies over what's behind it, such as Close beside an item's
 *  page. */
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
    <Sinking
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      focusable={!disabled}
      onPress={onPress}
      look={(pressed) => [styles.round, ...looksFor(look, pressed, disabled)]}
    >
      <Picture picture={picture} size={sizes.icon.round} colour={ink} />
    </Sinking>
  );
}

/** A picture alone in a touch target, with no outline, named by `label` for screen readers, such
 *  as Close above all the cards. Faint and off while `disabled`. */
export function PictureButton({
  label,
  picture,
  disabled = false,
  onPress,
}: {
  label: string;
  picture: PictureName;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Sinking
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      focusable={!disabled}
      onPress={onPress}
      look={() => styles.bare}
    >
      <Picture
        picture={picture}
        size={sizes.icon.large}
        colour={disabled ? colours.faint : colours.strong}
      />
    </Sinking>
  );
}

/** One of a row of tabs named by their titles, such as the cards' names under the row: small,
 *  pencil, and ink while it's the one `selected`. */
export function Tab({
  title,
  selected,
  onPress,
}: {
  title: string;
  selected: boolean;
  onPress: () => void;
}) {
  const look = selected ? "ink" : "pencil";
  return (
    <Sinking
      accessibilityRole="tab"
      aria-selected={selected}
      hitSlop={(sizes.touchTarget - sizes.smallButton) / 2}
      onPress={onPress}
      look={(pressed) => [styles.words, styles.small, ...looksFor(look, pressed, false)]}
    >
      <Text style={[text.smallButton, selected ? textState.reversed : null]}>{title}</Text>
    </Sinking>
  );
}

/** A small pencil pill naming something chosen for someone, such as the space a capture goes to,
 *  after a mark `before` it, such as the space's tab, with a cross after it: tapping it drops what
 *  it names. Named by `label` for screen readers, which should hold the `title`. */
export function DroppablePill({
  title,
  label,
  before,
  onDrop,
}: {
  title: string;
  label: string;
  before?: ReactNode;
  onDrop: () => void;
}) {
  return (
    <Sinking
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={(sizes.touchTarget - sizes.smallButton) / 2}
      onPress={onDrop}
      look={(pressed) => [
        styles.words,
        styles.small,
        styles.pill,
        ...looksFor("pencil", pressed, false),
      ]}
    >
      {before}
      <Text style={[text.message, styles.pillTitle]} numberOfLines={1}>
        {title}
      </Text>
      <Picture picture="close" size={sizes.icon.round} colour={colours.strong} />
    </Sinking>
  );
}

/** One of a row of small pills to choose between, such as the kinds of item a capture makes,
 *  filled while it's `chosen`: its `title` after a mark `before` it, which is drawn in `ink`, the
 *  colour of the words. A row of them is a radio group. */
export function PillChoice({
  title,
  chosen,
  before,
  onPress,
}: {
  title: string;
  chosen: boolean;
  before?: (ink: string) => ReactNode;
  onPress: () => void;
}) {
  const ink = chosen ? colours.sticker : colours.strong;
  return (
    <Sinking
      accessibilityRole="radio"
      aria-checked={chosen}
      accessibilityLabel={title}
      hitSlop={(sizes.touchTarget - sizes.smallButton) / 2}
      onPress={onPress}
      look={(pressed) => [
        styles.words,
        styles.small,
        styles.pill,
        styles.choice,
        ...(chosen ? [styles.chosen] : looksFor("pencil", pressed, false)),
      ]}
    >
      {before?.(ink)}
      <Text style={[text.smallButton, chosen ? textState.reversed : null]} numberOfLines={1}>
        {title}
      </Text>
    </Sinking>
  );
}

/** The capture button: dark and round with a plus, larger on a wide screen, and raised off the
 *  view it sits on, as is a notebook's New note in its place. `expanded` says whether what it
 *  opens is open, when it opens something. */
export function CaptureButton({
  label,
  expanded,
  onPress,
}: {
  label: string;
  expanded?: boolean;
  onPress: () => void;
}) {
  const { wide } = useLayout();
  const size = wide ? sizes.capture.wide : sizes.capture.phone;
  return (
    <Sinking
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-expanded={expanded}
      onPress={onPress}
      look={(pressed) => [
        styles.capture,
        { width: size, height: size },
        pressed ? looks.ink.pressed : null,
      ]}
    >
      <Picture picture="add" size={sizes.icon.capture} colour={colours.sticker} />
    </Sinking>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const useNativeDriver = Platform.OS !== "web";

/** Something pressed like a button, such as a round button lying over a page: it sinks
 *  `pressedSink` into the paper as it's pressed and rises again once it's let go, both at the Touch
 *  pace, and looks as `look` gives while it's `pressed` or not. */
export function Sinking({
  look,
  onPressIn,
  onPressOut,
  ...props
}: Omit<PressableProps, "style"> & { look: (pressed: boolean) => StyleProp<ViewStyle> }) {
  const [pressed, setPressed] = useState(false);
  const [sink] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const moving = moveAt(sink, pressed ? pressedSink : 0, paces.touch, useNativeDriver);
    moving.start();
    return () => moving.stop();
  }, [sink, pressed]);
  return (
    <AnimatedPressable
      {...props}
      onPressIn={(event) => {
        setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      style={[look(pressed), { transform: [{ translateY: sink }] }]}
    />
  );
}

function looksFor(look: ButtonLook, pressed: boolean, disabled: boolean): (ViewStyle | null)[] {
  const looking = looks[look];
  return [looking.rest, disabled ? looking.off : pressed ? looking.pressed : null];
}

const looks = {
  ink: StyleSheet.create({
    rest: { backgroundColor: colours.black, borderColor: colours.black },
    pressed: { boxShadow: boxShadow(depth.pressed) },
    off: { backgroundColor: colours.rule, borderColor: colours.rule },
  }),
  pencil: StyleSheet.create({
    rest: { borderColor: colours.outline },
    pressed: { backgroundColor: colours.shade, borderColor: colours.faint },
    off: { borderColor: colours.rule },
  }),
  reversed: StyleSheet.create({
    rest: { borderColor: "transparent" },
    pressed: { boxShadow: boxShadow(depth.pressed) },
    off: {},
  }),
  paper: StyleSheet.create({
    rest: {
      backgroundColor: colours.page,
      borderColor: colours.page,
      boxShadow: boxShadow(depth.overPage),
    },
    pressed: { backgroundColor: colours.shade, borderColor: colours.shade },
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
  withPicture: { flexDirection: "row", gap: spacing.small, paddingLeft: spacing.medium },
  small: {
    minHeight: sizes.smallButton,
    height: sizes.smallButton,
    paddingHorizontal: spacing.medium,
  },
  pill: { flexDirection: "row", gap: spacing.small, maxWidth: "100%" },
  pillTitle: { flexShrink: 1 },
  choice: { paddingLeft: spacing.small },
  chosen: { backgroundColor: colours.strong, borderColor: colours.strong },
  bare: {
    width: sizes.touchTarget,
    height: sizes.touchTarget,
    alignItems: "center",
    justifyContent: "center",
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
});
