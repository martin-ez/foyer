import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { Drawing, Path } from "../design/drawing";
import { type Icon, icons } from "../design/icons";
import { lines } from "../design/tokens";
import { keepsCaret } from "../design/views";
import { Words } from "../design/words";

/** The colour a tool's mark is drawn in, by whether it's set and whether its panel is open. */
export function useToolColour(isSet: boolean, isOpen: boolean): string {
  const { colours } = useDesign();
  return isSet ? colours.ink : isOpen ? colours.strong : colours.label;
}

/** A tool's mark that's a picture, `size` points wide before it grows with the text. */
export function PictureMark({
  icon,
  size = 18,
  isSet = false,
  isOpen = false,
}: {
  icon: Icon;
  size?: number;
  isSet?: boolean;
  isOpen?: boolean;
}) {
  const { grow } = useDesign();
  const colour = useToolColour(isSet, isOpen);
  return (
    <Drawing width={grow(size)} height={grow(size)} box={[24, 24]}>
      <Path d={icons[icon]} stroke={colour} strokeWidth={lines.icon} />
    </Drawing>
  );
}

/** A tool: a mark and a word, or the mark alone where there's no room for the word. It's light while
 *  nothing's set, and once something is, it's bold and says what. Behind one that's open is the
 *  colour of the space. Without an `onPress`, it only says what something is. */
export function Tool({
  mark,
  word,
  label,
  isSet = false,
  isOpen = false,
  shrinks = false,
  hue,
  onPress,
}: {
  mark: ReactNode;
  word: string | null;
  label: string;
  isSet?: boolean;
  isOpen?: boolean;
  /** Gives up some of its room to the others when there's too little, or only once those that shrink
   *  have none left to give. */
  shrinks?: boolean | "last";
  hue: Hue;
  onPress?: () => void;
}) {
  const { colours } = useDesign();
  const styles = useStyles();
  const says = (
    <>
      {mark}
      {word === null ? null : (
        <Words
          kind={isSet ? "toolSet" : "tool"}
          {...(isOpen && !isSet ? { tone: "strong" } : {})}
          numberOfLines={1}
          style={styles.word}
        >
          {word}
        </Words>
      )}
    </>
  );
  const style = [
    styles.tool,
    shrinks && styles.shrinks,
    shrinks === "last" && styles.shrinksLast,
    isOpen && { backgroundColor: colours.hues[hue].open },
  ];
  if (!onPress) {
    return (
      <View {...keepsCaret} style={style}>
        {says}
      </View>
    );
  }
  return (
    <Pressable
      role="button"
      aria-label={label}
      aria-pressed={isSet}
      {...keepsCaret}
      onPress={onPress}
      style={style}
    >
      {says}
    </Pressable>
  );
}

/** A tool that's only a mark, such as an arrow. One that can't be used now is pale, and a press on it
 *  leaves the caret where it is. */
export function MarkTool({
  label,
  can = true,
  onPress,
  children,
}: {
  label: string;
  can?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <View {...keepsCaret}>
      <Pressable
        role="button"
        aria-label={label}
        disabled={!can}
        onPress={onPress}
        style={[styles.markTool, !can && styles.pale]}
      >
        {children}
      </Pressable>
    </View>
  );
}

const useStyles = stylesFrom(({ grow, radii, sizes, spacing }) => ({
  tool: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.close,
    flexShrink: 0,
    height: sizes.tool,
    paddingHorizontal: grow(8),
    borderRadius: radii.tool,
  },
  shrinks: { flexShrink: 1000, minWidth: 0 },
  shrinksLast: { flexShrink: 1 },
  word: { flexShrink: 1 },
  markTool: {
    width: sizes.tool,
    height: sizes.tool,
    alignItems: "center",
    justifyContent: "center",
  },
  pale: { opacity: 0.35, pointerEvents: "none" },
}));
