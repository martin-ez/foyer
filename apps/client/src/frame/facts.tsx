import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import { Dotted } from "../design/dotted";
import { SpaceTab } from "../design/marks";
import { ringed } from "../design/views";
import { Words } from "../design/words";

/** The line under an item's title, which says when it is and the space it's in. "in" stays with the
 *  space, and lines up with the rest when they start a line of their own. */
export function Facts({ when, space }: { when: ReactNode; space: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.facts}>
      <View style={styles.when}>{when}</View>
      <View style={styles.inSpace}>
        <Words kind="facts" style={styles.in}>
          in
        </Words>
        {space}
      </View>
    </View>
  );
}

/** A fact that opens something, such as the space an item is in, with that space's tab. What it says
 *  in pieces has dots between them. */
export function FactsButton({
  tab,
  onPress,
  children,
}: {
  tab?: Hue;
  onPress: () => void;
  children: string | string[];
}) {
  const styles = useStyles();
  return (
    <Pressable role="button" onPress={onPress} style={[styles.button, tab && styles.withTab]}>
      <View {...ringed()} style={styles.says}>
        {tab ? (
          <View style={styles.tab}>
            <SpaceTab hue={tab} />
          </View>
        ) : null}
        <Dotted kind="facts" style={styles.underlined}>
          {children}
        </Dotted>
      </View>
    </Pressable>
  );
}

const useStyles = stylesFrom(({ colours, grow, spacing, text }) => ({
  facts: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    paddingHorizontal: spacing.mark,
    paddingTop: grow(1),
    paddingBottom: spacing.close + grow(3),
  },
  when: { maxWidth: "100%", marginRight: -(spacing.close + 2) },
  inSpace: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "flex-start",
    paddingLeft: spacing.close + 2,
    pointerEvents: "box-none",
  },
  in: { paddingTop: grow(6) },
  button: {
    maxWidth: "100%",
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    minHeight: grow(36),
    paddingHorizontal: spacing.close + 2,
  },
  withTab: { alignItems: "flex-start", paddingVertical: grow(6) },
  says: {
    maxWidth: "100%",
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.close,
  },
  tab: { height: text.facts.lineHeight, justifyContent: "center" },
  underlined: {
    textDecorationLine: "underline",
    textDecorationColor: colours.underline,
    textDecorationThickness: 1,
    textUnderlineOffset: 4,
  } as object,
}));
