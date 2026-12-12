import { type ReactNode, useMemo, useRef, useState } from "react";
import {
  type AccessibilityActionEvent,
  Animated,
  type GestureResponderEvent,
  type LayoutRectangle,
  PanResponder,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import { useReduceMotion } from "../design/motion";
import { Picture } from "../design/pictures";
import { text, titleStyle, useLayout } from "../design/styles";
import { colours, letGoPoints, sizes, spacing, titleTurn } from "../design/tokens";
import { fingerOf } from "../design/touches";
import { usePageTools, useToolsCompact, useToolsInTitle } from "../page/page-tools";
import { type CardsHandle, useCardsHandle } from "./cards-handle";
import type { Way } from "./next-place";
import {
  type PlaceTitle,
  type SwipeHandle,
  useArrival,
  useLeavingPrint,
  useOnTravellingPaper,
  usePlaceSwipeHandle,
  usePlacesBeside,
  usePrintIn,
  useSayTitle,
  useSwipeHere,
  useSwipeValues,
} from "./place-swipe";
import { type TitleTurn, useTitleTurn } from "./title-turn";

const pullAfterPoints = 8;

type Point = { x: number; y: number };

/** A view's title row: a control before the title, if any, the title, what lies `beside` it, the
 *  line under it, its page's tools and the view's controls. Inside the frame, the title takes the
 *  view out to all the cards, and a swipe along the row moves to the place beside. */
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
  const swipe = usePlaceSwipeHandle();
  const placesBeside = usePlacesBeside();
  const tools = usePageTools();
  const compact = useToolsCompact();
  const held = useToolsInTitle() ? tools : null;
  const across = held?.whole === true && compact;
  const shown = across ? null : held;
  const leaving = useLeavingPrint();
  const arrival = useArrival();
  const { waiting, printed } = usePrintIn();
  const [width, setWidth] = useState(0);
  const [contentsAt, setContentsAt] = useState<Point>({ x: 0, y: 0 });
  const [titleAt, setTitleAt] = useState<Point>({ x: 0, y: 0 });
  const onPaper = useOnTravellingPaper();
  const here = useSwipeHere();
  const turn = useTitleTurn();
  const leftByPaper = !onPaper && here?.at === "going" && here.paper && here.crossed;
  const turning = useTurning(leftByPaper ? null : turn);
  const at = { x: contentsAt.x + titleAt.x, y: contentsAt.y + titleAt.y };
  useSayTitle(title, width > 0 ? at : null, cards !== null && !onPaper);
  const rest: Animated.WithAnimatedValue<ViewStyle> | null = waiting
    ? styles.unprinted
    : printed
      ? { opacity: printed }
      : null;
  const words = arrival?.name === title ? null : rest;
  const swipes = cards !== null && swipe !== null && !across && !shown?.whole;
  const look = [titleStyle(layout), styles.words, words as Animated.WithAnimatedValue<TextStyle>];
  const drop = layout.wide ? sizes.handleDrop.wide : sizes.handleDrop.phone;
  const named = (
    <>
      <Animated.Text style={look}>{title}</Animated.Text>
      <Animated.View style={[{ marginTop: drop }, words]}>
        <Picture picture="down" size={sizes.icon.small} colour={colours.strong} />
      </Animated.View>
    </>
  );
  return (
    <SwipesAlong
      swipe={swipes ? swipe : null}
      style={[styles.row, { paddingHorizontal: layout.margin }, turning]}
      onLayout={(laid) => {
        setWidth(laid.width);
        turn?.onBottom?.(laid.y + laid.height);
      }}
    >
      <Animated.View
        style={[styles.contents, across ? styles.under : null, leaving]}
        aria-hidden={across}
        onLayout={({ nativeEvent }) => {
          if (laidOut(nativeEvent.layout)) setContentsAt(nativeEvent.layout);
        }}
      >
        {before ? <Animated.View style={[styles.before, rest]}>{before}</Animated.View> : null}
        <View
          style={styles.title}
          onLayout={({ nativeEvent }) => {
            if (laidOut(nativeEvent.layout)) setTitleAt(nativeEvent.layout);
          }}
        >
          {cards ? (
            <View accessibilityRole="header">
              <Handle
                cards={cards}
                label={`${title}: show all the cards`}
                beside={swipes ? placesBeside : null}
                onGo={(way) => swipe?.go(way)}
              >
                {named}
              </Handle>
            </View>
          ) : (
            <Animated.Text style={look} accessibilityRole="header">
              {title}
            </Animated.Text>
          )}
          {subtitle ? (
            <Animated.Text style={[text.subtitle, rest as Animated.WithAnimatedValue<TextStyle>]}>
              {subtitle}
            </Animated.Text>
          ) : null}
        </View>
        {shown?.whole ? (
          <Animated.View style={[styles.whole, rest]}>{shown.tools}</Animated.View>
        ) : (
          <>
            {beside ? <Animated.View style={[styles.beside, rest]}>{beside}</Animated.View> : null}
            {shown || children ? (
              <Animated.View style={[styles.end, rest]}>
                {shown?.tools}
                {children}
              </Animated.View>
            ) : null}
          </>
        )}
      </Animated.View>
      {across && held ? (
        <View style={[styles.across, { left: layout.margin, right: layout.margin }]}>
          {held.tools}
        </View>
      ) : null}
      {cards ? (
        <NextName
          width={width}
          titleAt={at}
          inset={layout.margin}
          look={[titleStyle(layout), styles.words]}
          drop={drop}
        />
      ) : null}
    </SwipesAlong>
  );
}

function laidOut({ width }: { width: number }): boolean {
  return width > 0;
}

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

function SwipesAlong({
  swipe,
  style,
  onLayout,
  children,
}: {
  swipe: SwipeHandle | null;
  style: Animated.WithAnimatedValue<StyleProp<ViewStyle>>;
  onLayout: (laid: LayoutRectangle) => void;
  children: ReactNode;
}) {
  const pencil = useRef(false);
  const width = useRef(0);
  const latest = useRef(swipe);
  latest.current = swipe;
  const responder = useMemo(() => {
    const letGo = ({ nativeEvent }: GestureResponderEvent) =>
      latest.current?.letGo(nativeEvent.timestamp);
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        latest.current !== null &&
        !pencil.current &&
        Math.abs(dx) > pullAfterPoints &&
        Math.abs(dx) > Math.abs(dy),
      onPanResponderGrant: (event) =>
        latest.current?.hold(fingerOf(event), event.nativeEvent.timestamp, width.current),
      onPanResponderMove: (event) =>
        latest.current?.follow(fingerOf(event), event.nativeEvent.timestamp),
      onPanResponderRelease: letGo,
      onPanResponderTerminate: letGo,
      onPanResponderTerminationRequest: () => false,
    });
  }, []);
  return (
    <Animated.View
      style={style}
      {...responder.panHandlers}
      onPointerDown={({ nativeEvent }) => {
        pencil.current = nativeEvent.pointerType === "pen";
      }}
      onLayout={({ nativeEvent }) => {
        if (!laidOut(nativeEvent.layout)) return;
        width.current = nativeEvent.layout.width;
        onLayout(nativeEvent.layout);
      }}
    >
      {children}
    </Animated.View>
  );
}

function NextName({
  width,
  titleAt,
  inset,
  look,
  drop,
}: {
  width: number;
  titleAt: Point;
  inset: number;
  look: StyleProp<TextStyle>;
  drop: number;
}) {
  const here = useSwipeHere();
  const values = useSwipeValues();
  const onPaper = useOnTravellingPaper();
  if (!here || !values || here.way === null || width <= 0) return null;
  const next = here.names[here.way];
  if (next === null) return null;
  const name = next.title;
  const at = next.at ?? { x: titleAt.x, y: spacing.small };
  const { along, gone, named } = values;
  const third = letGoPoints.along.goesOnAt;
  const coming = here.at !== "going";
  const printedHere = here.crossed && !(onPaper && here.at === "going" && here.paper);
  return (
    <View pointerEvents="none" aria-hidden style={styles.overNames}>
      {coming ? (
        <Animated.View
          style={[
            styles.edge,
            here.way === 1 ? { left: width } : { left: -width },
            {
              width,
              opacity: gone.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
              transform: [{ translateX: Animated.multiply(along, width) }],
            },
          ]}
        >
          <Animated.Text
            numberOfLines={1}
            style={[
              look,
              styles.edgeName,
              here.way === 1 ? { paddingLeft: inset } : [styles.fromLeft, { paddingRight: inset }],
              {
                top: at.y,
                opacity: along.interpolate({
                  inputRange: [-third, 0, third],
                  outputRange: [1, 0, 1],
                  extrapolate: "clamp",
                }),
              },
            ]}
          >
            {name}
          </Animated.Text>
        </Animated.View>
      ) : null}
      {printedHere ? (
        <Animated.View
          style={[styles.handle, styles.printedName, { left: at.x, top: at.y, opacity: named }]}
        >
          <Text style={look} numberOfLines={1}>
            {name}
          </Text>
          <View style={{ marginTop: drop }}>
            <Picture picture="down" size={sizes.icon.small} colour={colours.strong} />
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

function Handle({
  cards,
  label,
  beside,
  onGo,
  children,
}: {
  cards: CardsHandle;
  label: string;
  beside: Readonly<Record<Way, PlaceTitle | null>> | null;
  onGo: (way: Way) => void;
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
  const next = beside?.[1];
  const before = beside?.[-1];
  const actions = [
    ...(next ? [{ name: "next", label: `Next place: ${next.title}` }] : []),
    ...(before ? [{ name: "previous", label: `Place before: ${before.title}` }] : []),
  ];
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
        accessibilityActions={actions.length > 0 ? actions : undefined}
        onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent) => {
          if (nativeEvent.actionName === "next") onGo(1);
          else if (nativeEvent.actionName === "previous") onGo(-1);
        }}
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
  unprinted: { opacity: 0 },
  overNames: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: "hidden",
  },
  edge: { position: "absolute", top: 0, bottom: 0, backgroundColor: colours.surface },
  edgeName: { position: "absolute", left: 0, right: 0, color: colours.faint },
  fromLeft: { textAlign: "right" },
  printedName: { position: "absolute" },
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
