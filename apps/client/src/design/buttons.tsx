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
  holdToLift,
  lines,
  paces,
  pressedSink,
  radii,
  sizes,
  spacing,
} from "./tokens";

/** How a button looks: ink, filled dark, for the one thing to do; pencil, outlined, for any other;
 *  reversed, words in paper on something dark; bare, heavier words alone; link, words in the
 *  Pencil's blue, for a way back; and quiet, words in the labels' colour, kept out of the way. */
export type ButtonLook = "ink" | "pencil" | "reversed" | "paper" | "bare" | "link" | "quiet";

/** What a round button shows in place of words. */
export type ButtonPicture = "add" | "close";

/** What a button shows before its words: a plus or a cross, or a page with a plus, to add one,
 *  or a clock or the mark of repeating, for a time or how something repeats. */
export type WordsPicture = ButtonPicture | "addPage" | "clock" | "repeat";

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
      : look === "link"
        ? colours.blue
        : look === "quiet" || picture === "clock"
          ? colours.label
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
        look === "link" || look === "quiet" ? styles.link : null,
        ...looksFor(look, pressed, disabled),
      ]}
    >
      {picture ? <Picture picture={picture} size={pictureSize} colour={ink} /> : null}
      <Text
        style={[
          small ? text.smallButton : text.button,
          look === "pencil" || look === "bare" || look === "link" || look === "quiet"
            ? null
            : textState.reversed,
          look === "reversed" || look === "bare" ? textState.chosen : null,
          look === "link" ? textState.linked : look === "quiet" ? textState.quiet : null,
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
 *  as Close above all the cards, or `small`, as a chip's height among the capture's chips. Faint
 *  and off while `disabled`; `expanded` says whether what it opens is open. */
export function PictureButton({
  label,
  picture,
  small = false,
  disabled = false,
  expanded,
  onPress,
}: {
  label: string;
  picture: PictureName;
  small?: boolean;
  disabled?: boolean;
  expanded?: boolean;
  onPress: () => void;
}) {
  return (
    <Sinking
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      aria-expanded={expanded}
      disabled={disabled}
      focusable={!disabled}
      hitSlop={small ? (sizes.touchTarget - sizes.captureSheet.chip) / 2 : undefined}
      onPress={onPress}
      look={() => [
        small ? styles.bareSmall : styles.bare,
        small && expanded ? styles.bareOpen : null,
      ]}
    >
      <Picture
        picture={picture}
        size={small ? sizes.icon.button : sizes.icon.large}
        colour={disabled ? colours.faint : small ? colours.label : colours.strong}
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

/** A chip printed under the capture's line, naming what's chosen, such as where it goes, after a
 *  mark `before` it or a `picture`; a tap opens what changes it, `expanded` while open. `faint`
 *  while it names nothing yet; named by `label` for screen readers, holding the `title`. With
 *  `chosen` it's a choice of a radio group, or with `checked` one of a list of choices that each
 *  turn on or off, filled while on. */
export function Chip({
  title,
  label,
  before,
  picture,
  after,
  counted,
  faint = false,
  chosen,
  checked,
  expanded,
  onPress,
}: {
  title: string;
  label: string;
  before?: ReactNode;
  picture?: PictureName;
  /** A mark after its words, such as that a task repeats. */
  after?: PictureName;
  /** What it counts, after its words, such as how many tasks the capture has sent into it. */
  counted?: ReactNode;
  faint?: boolean;
  /** Makes it a choice of a radio group, filled while chosen. */
  chosen?: boolean;
  /** Makes it a choice that turns on or off on its own, filled while on. */
  checked?: boolean;
  expanded?: boolean;
  onPress: () => void;
}) {
  const on = chosen ?? checked;
  const ink = on ? colours.sticker : faint ? colours.faint : colours.strong;
  return (
    <Sinking
      accessibilityRole={
        chosen !== undefined ? "radio" : checked !== undefined ? "checkbox" : "button"
      }
      aria-checked={on}
      aria-expanded={expanded}
      accessibilityLabel={label}
      hitSlop={(sizes.touchTarget - sizes.captureSheet.chip) / 2}
      onPress={onPress}
      look={(pressed) => [
        styles.chip,
        faint ? styles.chipFaint : null,
        on ? styles.chosen : pressed || expanded ? looks.pencil.pressed : null,
      ]}
    >
      {before}
      {picture ? <Picture picture={picture} size={sizes.mark.small} colour={ink} /> : null}
      <Text
        style={[text.smallButton, on ? textState.reversed : faint ? styles.chipFaintText : null]}
        numberOfLines={1}
      >
        {title}
      </Text>
      {counted}
      {after ? <Picture picture={after} size={sizes.mark.small} colour={ink} /> : null}
    </Sinking>
  );
}

/** The round ink button at the end of the capture's line that sends what's written, named by
 *  `label` for screen readers: grey and off while there's nothing to send. */
export function SendButton({
  label,
  disabled,
  onPress,
  held,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
  /** What holding it does instead, and its name for screen readers, which offer it as an action. */
  held?: { label: string; onHold: () => void };
}) {
  return (
    <Sinking
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      hitSlop={(sizes.touchTarget - sizes.captureSheet.send) / 2}
      onPress={onPress}
      onLongPress={held?.onHold}
      delayLongPress={holdToLift}
      accessibilityActions={held ? [{ name: "longpress", label: held.label }] : undefined}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === "longpress") held?.onHold();
      }}
      look={(pressed) => [
        styles.send,
        disabled ? looks.ink.off : pressed ? looks.ink.pressed : null,
      ]}
    >
      <Picture picture="send" size={sizes.mark.small} colour={colours.sticker} />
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
  bare: StyleSheet.create({
    rest: { borderColor: "transparent" },
    pressed: { backgroundColor: colours.shade },
    off: {},
  }),
  link: StyleSheet.create({
    rest: { borderColor: "transparent" },
    pressed: { backgroundColor: colours.shade },
    off: {},
  }),
  quiet: StyleSheet.create({
    rest: { borderColor: "transparent" },
    pressed: { backgroundColor: colours.shade },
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
  link: { paddingHorizontal: spacing.small },
  small: {
    minHeight: sizes.smallButton,
    height: sizes.smallButton,
    paddingHorizontal: spacing.medium,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sizes.spaceTab.gap,
    maxWidth: "100%",
    height: sizes.captureSheet.chip,
    paddingHorizontal: spacing.medium,
    borderWidth: lines.hairline,
    borderColor: colours.outline,
    borderRadius: radii.round,
  },
  chipFaint: { borderColor: colours.rule },
  chipFaintText: { color: colours.label },
  chosen: { backgroundColor: colours.strong, borderColor: colours.strong },
  send: {
    width: sizes.captureSheet.send,
    height: sizes.captureSheet.send,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.round,
    backgroundColor: colours.black,
  },
  bare: {
    width: sizes.touchTarget,
    height: sizes.touchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  bareSmall: {
    width: sizes.captureSheet.chip,
    height: sizes.captureSheet.chip,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.round,
  },
  bareOpen: { backgroundColor: colours.shade },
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
