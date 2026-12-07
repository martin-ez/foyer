import { type ReactNode, useMemo, useRef } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { Picture } from "../design/pictures";
import { text, titleStyle, useLayout } from "../design/styles";
import { colours, sizes, spacing } from "../design/tokens";
import { type CardsHandle, useCardsHandle } from "./cards-handle";

const pullAfterPoints = 8;

/** A view's title row: a control before the title, if any, the title, the line under it, what
 *  lies `beside` the title, such as the chips of whoever sees a space, and the view's controls,
 *  which wrap when they don't fit. Inside the frame, tapping the title or pulling it down shrinks
 *  the view into its card. */
export function TitleRow({
  title,
  subtitle,
  before,
  beside,
  children,
}: {
  title: string;
  subtitle?: string;
  before?: ReactNode;
  beside?: ReactNode;
  children?: ReactNode;
}) {
  const layout = useLayout();
  const cards = useCardsHandle();
  const words = <Text style={[titleStyle(layout), styles.words]}>{title}</Text>;
  return (
    <View style={[styles.row, { paddingHorizontal: layout.margin }]}>
      {before ? <View style={styles.before}>{before}</View> : null}
      <View style={styles.title}>
        {cards ? (
          <View accessibilityRole="header">
            <Handle cards={cards} label={`${title}: show all the cards`}>
              {words}
              <View
                style={{ marginTop: layout.wide ? sizes.handleDrop.wide : sizes.handleDrop.phone }}
              >
                <Picture picture="down" size={sizes.icon.small} colour={colours.strong} />
              </View>
            </Handle>
          </View>
        ) : (
          <Text style={[titleStyle(layout), styles.words]} accessibilityRole="header">
            {title}
          </Text>
        )}
        {subtitle ? <Text style={text.subtitle}>{subtitle}</Text> : null}
      </View>
      {beside ? <View style={styles.beside}>{beside}</View> : null}
      {children ? <View style={styles.end}>{children}</View> : null}
    </View>
  );
}

function Handle({
  cards,
  label,
  children,
}: {
  cards: CardsHandle;
  label: string;
  children: ReactNode;
}) {
  const ignoreTheClickAfterAPull = useRef(false);
  const latest = useRef(cards);
  latest.current = cards;
  const responder = useMemo(() => {
    const letGo = (dy: number, vy: number) => {
      setTimeout(() => {
        ignoreTheClickAfterAPull.current = false;
      });
      latest.current.letGo(dy, vy);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        dy > pullAfterPoints && Math.abs(dy) > Math.abs(dx),
      onPanResponderGrant: () => {
        ignoreTheClickAfterAPull.current = true;
      },
      onPanResponderMove: (_, { dy }) => latest.current.pull(dy),
      onPanResponderRelease: (_, { dy, vy }) => letGo(dy, vy),
      onPanResponderTerminate: (_, { dy, vy }) => letGo(dy, vy),
    });
  }, []);
  return (
    <View {...responder.panHandlers}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          if (!ignoreTheClickAfterAPull.current) cards.show();
        }}
        style={styles.handle}
      >
        {children}
      </Pressable>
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
  before: { marginLeft: -(sizes.touchTarget - sizes.icon.large) / 2 },
  title: { flexShrink: 1 },
  beside: { marginLeft: spacing.extraSmall },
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
