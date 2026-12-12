import { type ReactNode, useMemo, useRef } from "react";
import {
  Animated,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useReduceMotion } from "../design/motion";
import { Picture } from "../design/pictures";
import { text, titleStyle, useLayout } from "../design/styles";
import { colours, sizes, spacing, titleTurn } from "../design/tokens";
import { fingerOf } from "../design/touches";
import { usePageTools, useToolsCompact, useToolsInTitle } from "../page/page-tools";
import { type CardsHandle, useCardsHandle } from "./cards-handle";
import { type TitleTurn, useTitleTurn } from "./title-turn";

const pullAfterPoints = 8;

/** A view's title row: a control before the title, if any, the title, what lies `beside` it, the
 *  line under it, its page's tools and the view's controls, which wrap when they don't fit. Inside
 *  the frame, a finger tapping or pulling down the title takes the view out to all the cards. */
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
  const turn = useTitleTurn();
  const turning = useTurning(turn);
  return (
    <Animated.View
      style={[styles.row, { paddingHorizontal: layout.margin }, turning]}
      onLayout={
        turn?.onBottom
          ? ({ nativeEvent }: LayoutChangeEvent) => {
              turn.onBottom?.(nativeEvent.layout.y + nativeEvent.layout.height);
            }
          : undefined
      }
    >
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
    </Animated.View>
  );
}

/** How a title row that `turn`s moves: risen and faded, or in its place, kept there while what
 *  it's drawn in is pulled away under it. With Reduce Motion on, it only fades. */
function useTurning(turn: TitleTurn | null) {
  const reduce = useReduceMotion();
  const shown = turn?.shown;
  const held = turn?.held;
  return useMemo(() => {
    if (!shown) return null;
    const risen = shown.interpolate({
      inputRange: [0, 1],
      outputRange: [reduce ? 0 : -titleTurn.rise, 0],
    });
    return {
      opacity: shown,
      transform: [{ translateY: held ? Animated.add(held, risen) : risen }],
    };
  }, [shown, held, reduce]);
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
  const pencil = useRef(false);
  const latest = useRef(cards);
  latest.current = cards;
  const responder = useMemo(() => {
    const letGo = ({ nativeEvent }: GestureResponderEvent) => {
      setTimeout(() => {
        ignoreTheClickAfterAPull.current = false;
      });
      latest.current.letGo(nativeEvent.timestamp);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        !pencil.current && dy > pullAfterPoints && Math.abs(dy) > Math.abs(dx),
      onPanResponderGrant: (event) => {
        ignoreTheClickAfterAPull.current = true;
        latest.current.hold(fingerOf(event), event.nativeEvent.timestamp);
      },
      onPanResponderMove: (event) =>
        latest.current.pull(fingerOf(event), event.nativeEvent.timestamp),
      onPanResponderRelease: letGo,
      onPanResponderTerminate: letGo,
      onPanResponderTerminationRequest: () => false,
    });
  }, []);
  return (
    <View
      {...responder.panHandlers}
      onPointerDown={({ nativeEvent }) => {
        pencil.current = nativeEvent.pointerType === "pen";
      }}
    >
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
