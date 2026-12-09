import { type ReactNode, useMemo, useRef } from "react";
import { PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { Picture } from "../design/pictures";
import { text, titleStyle, useLayout } from "../design/styles";
import { colours, sizes, spacing } from "../design/tokens";
import { usePageTools, useToolsCompact, useToolsInTitle } from "../page/page-tools";
import { type CardsHandle, useCardsHandle } from "./cards-handle";

const pullAfterPoints = 8;

/** A view's title row: a control before the title, if any, the title, what lies `beside` it, the
 *  line under it, the view's controls, which wrap when they don't fit, and the tools of the page
 *  held in it, such as a spread page's. While its text is placed or edited, the text's tools take
 *  the row beside the title, or on a phone the whole row, over the title, which keeps its height.
 *  Inside the frame, tapping the title or pulling it down shrinks the view into its card. */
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
  const tools = usePageTools();
  const compact = useToolsCompact();
  const held = useToolsInTitle() ? tools : null;
  const across = held?.whole === true && compact;
  const shown = across ? null : held;
  const words = <Text style={[titleStyle(layout), styles.words]}>{title}</Text>;
  return (
    <View style={[styles.row, { paddingHorizontal: layout.margin }]}>
      <View style={[styles.contents, across ? styles.under : null]} aria-hidden={across}>
        {before ? <View style={styles.before}>{before}</View> : null}
        <View style={styles.title}>
          {cards ? (
            <View accessibilityRole="header">
              <Handle cards={cards} label={`${title}: show all the cards`}>
                {words}
                <View
                  style={{
                    marginTop: layout.wide ? sizes.handleDrop.wide : sizes.handleDrop.phone,
                  }}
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
        {shown?.whole ? (
          <View style={styles.whole}>{shown.tools}</View>
        ) : (
          <>
            {beside ? <View style={styles.beside}>{beside}</View> : null}
            {shown || children ? (
              <View style={styles.end}>
                {shown?.tools}
                {children}
              </View>
            ) : null}
          </>
        )}
      </View>
      {across && held ? (
        <View style={[styles.across, { left: layout.margin, right: layout.margin }]}>
          {held.tools}
        </View>
      ) : null}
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
 *  such as Previous day and Next day. One that can't move is faint. */
export function Arrows({
  unit,
  onStep,
  canGoBack = true,
  canGoOn = true,
}: {
  unit: string;
  onStep: (steps: -1 | 1) => void;
  canGoBack?: boolean;
  canGoOn?: boolean;
}) {
  const arrow = (steps: -1 | 1, can: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${steps < 0 ? "Previous" : "Next"} ${unit}`}
      aria-disabled={!can}
      disabled={!can}
      focusable={can}
      onPress={() => onStep(steps)}
      style={styles.arrow}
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
    justifyContent: "center",
    minHeight: sizes.touchTarget + spacing.extraSmall,
    paddingVertical: spacing.small,
    backgroundColor: colours.surface,
  },
  contents: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing.small,
  },
  under: { opacity: 0, pointerEvents: "none" },
  across: {
    position: "absolute",
    top: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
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
  whole: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" },
  arrows: { flexDirection: "row" },
  arrow: {
    width: sizes.touchTarget,
    height: sizes.touchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
});
