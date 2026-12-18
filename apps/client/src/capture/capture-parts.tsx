import { type ReactNode, useEffect, useState } from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { moveAt } from "../design/motion";
import { Picture } from "../design/pictures";
import { text, textState } from "../design/styles";
import { boxShadow, colours, depth, paces, radii, sizes, spacing } from "../design/tokens";

const useNativeDriver = Platform.OS !== "web";

/** One of the kinds the capture's menu offers: its name, and the mark before it. */
export type KindChoice<Kind extends string> = {
  readonly kind: Kind;
  readonly title: string;
  readonly mark: ReactNode;
};

/** The capture's menu of kinds, lifted out of its kind: each kind with its mark, the one `chosen`
 *  ticked. */
export function KindsMenu<Kind extends string>({
  kinds,
  chosen,
  onChoose,
}: {
  kinds: readonly KindChoice<Kind>[];
  chosen: Kind;
  onChoose: (kind: Kind) => void;
}) {
  return (
    <View style={styles.menu} accessibilityRole="radiogroup" accessibilityLabel="Kind">
      {kinds.map(({ kind, title, mark }) => {
        const on = kind === chosen;
        return (
          <Pressable
            key={kind}
            accessibilityRole="radio"
            aria-checked={on}
            accessibilityLabel={title}
            onPress={() => onChoose(kind)}
            style={({ pressed }) => [styles.menuItem, pressed ? styles.menuPressed : null]}
          >
            {mark}
            <Text style={[text.entry, styles.menuTitle, on ? textState.chosen : null]}>
              {title}
            </Text>
            {on ? (
              <Picture
                picture="chosen"
                size={sizes.captureSheet.menu.tick}
                colour={colours.strong}
              />
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** What fades in as it first shows, such as a chip under the capture's line. */
export function FadeIn({ children }: { children: ReactNode }) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const fading = moveAt(opacity, 1, paces.touch, useNativeDriver);
    fading.start();
    return () => fading.stop();
  }, [opacity]);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

/** Whether a key was pressed with ⌘, or Control off a Mac. */
export function withCommand(key: object): boolean {
  return ("metaKey" in key && key.metaKey === true) || ("ctrlKey" in key && key.ctrlKey === true);
}

const styles = StyleSheet.create({
  menu: {
    width: sizes.captureSheet.menu.width,
    marginLeft: spacing.extraSmall,
    marginBottom: spacing.small,
    paddingVertical: spacing.extraSmall,
    backgroundColor: colours.sticker,
    borderRadius: radii.menu,
    boxShadow: boxShadow(depth.lifted),
    transform: [{ rotate: `${sizes.captureSheet.menu.turn}deg` }],
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.medium,
    height: sizes.touchTarget,
    paddingHorizontal: spacing.medium,
  },
  menuPressed: { backgroundColor: colours.shade },
  menuTitle: { flex: 1 },
});
