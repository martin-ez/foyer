import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import { Dotted } from "../design/dotted";
import { SpaceTab } from "../design/marks";

/** The line under an item's title, which says when it is and where it lives. */
export function Facts({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.facts}>{children}</View>;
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
    <Pressable role="button" onPress={onPress} style={styles.button}>
      {tab ? <SpaceTab hue={tab} /> : null}
      <Dotted kind="facts" style={styles.underlined}>
        {children}
      </Dotted>
    </Pressable>
  );
}

const useStyles = stylesFrom(({ colours, grow, spacing }) => ({
  facts: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    paddingHorizontal: spacing.mark,
    paddingTop: grow(1),
    paddingBottom: spacing.close + grow(3),
  },
  button: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.close,
    minHeight: grow(36),
    paddingHorizontal: spacing.close + 2,
  },
  underlined: {
    textDecorationLine: "underline",
    textDecorationColor: colours.underline,
    textDecorationThickness: 1,
    textUnderlineOffset: 4,
  } as object,
}));
