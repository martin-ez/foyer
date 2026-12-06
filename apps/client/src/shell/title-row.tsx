import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Picture } from "../design/pictures";
import { text, titleStyle, useLayout } from "../design/styles";
import { colours, sizes, spacing } from "../design/tokens";

/** A view's title row: its title, the line under it when there's something to say, and the view's
 *  controls at the end, which wrap under the title when they don't fit. With `onShowCards`, the
 *  title is the handle back to all the cards, with a chevron beside it. */
export function TitleRow({
  title,
  subtitle,
  onShowCards,
  children,
}: {
  title: string;
  subtitle?: string;
  onShowCards?: () => void;
  children?: ReactNode;
}) {
  const layout = useLayout();
  const words = <Text style={[titleStyle(layout), styles.words]}>{title}</Text>;
  return (
    <View style={[styles.row, { paddingHorizontal: layout.margin }]}>
      <View style={styles.title}>
        {onShowCards ? (
          <View accessibilityRole="header">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${title}: show all the cards`}
              onPress={onShowCards}
              style={styles.handle}
            >
              {words}
              <View
                style={{ marginTop: layout.wide ? sizes.handleDrop.wide : sizes.handleDrop.phone }}
              >
                <Picture picture="down" size={sizes.icon.small} colour={colours.strong} />
              </View>
            </Pressable>
          </View>
        ) : (
          <Text style={[titleStyle(layout), styles.words]} accessibilityRole="header">
            {title}
          </Text>
        )}
        {subtitle ? <Text style={text.subtitle}>{subtitle}</Text> : null}
      </View>
      {children ? <View style={styles.end}>{children}</View> : null}
    </View>
  );
}

/** Arrows to what comes before and after what a view shows, named by what they move by `unit`,
 *  such as Previous day and Next day. One that can't move is faint. A `tight` pair is narrower,
 *  for a phone's row that also holds the Calendar's switch. */
export function Arrows({
  unit,
  onStep,
  canGoBack = true,
  canGoOn = true,
  tight = false,
}: {
  unit: string;
  onStep: (steps: -1 | 1) => void;
  canGoBack?: boolean;
  canGoOn?: boolean;
  tight?: boolean;
}) {
  const width = tight ? sizes.tightArrow : sizes.touchTarget;
  const arrow = (steps: -1 | 1, can: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${steps < 0 ? "Previous" : "Next"} ${unit}`}
      aria-disabled={!can}
      disabled={!can}
      focusable={can}
      onPress={() => onStep(steps)}
      style={[styles.arrow, { width }]}
    >
      <Picture
        picture={steps < 0 ? "previous" : "next"}
        size={sizes.icon.large}
        colour={can ? colours.strong : colours.faint}
      />
    </Pressable>
  );
  return (
    <View style={styles.arrows}>
      {arrow(-1, canGoBack)}
      {arrow(1, canGoOn)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    zIndex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing.small,
    minHeight: sizes.touchTarget + spacing.extraSmall,
    paddingVertical: spacing.small,
    backgroundColor: colours.surface,
  },
  title: { flexShrink: 1 },
  handle: { flexDirection: "row", alignItems: "flex-start", gap: spacing.extraSmall },
  words: { flexShrink: 1 },
  end: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.extraSmall,
    marginLeft: "auto",
  },
  arrows: { flexDirection: "row" },
  arrow: { height: sizes.touchTarget, alignItems: "center", justifyContent: "center" },
});
