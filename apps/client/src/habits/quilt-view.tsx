import { addDays, daysBetween } from "@foyer/shared";
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  type HostInstance,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  type ScrollViewInstance,
  View,
} from "react-native";
import { quiltColour } from "../design/colours";
import { stylesFrom, useDesign } from "../design/design";
import { Drawing, Path } from "../design/drawing";
import { FadedEdge } from "../design/faded-edge";
import { elementOf } from "../design/moved-view";
import { ScrollView } from "../design/scroll-view";
import { quilt as sizes } from "../design/tokens";
import { ringedWithin } from "../design/views";
import { Words } from "../design/words";
import { pressPoint } from "../frame/press-point";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { useView } from "../household/household-context";
import { useGoesOnAside } from "./goes-on-aside";
import { type QuiltedHabit, quiltDayWords, quiltOf } from "./quilt";
import { quiltDay, quiltDrawn, quiltScrolled, showQuiltDay } from "./quilt-at";
import {
  dayUnder,
  layQuilt,
  monthsOver,
  type QuiltLayout,
  quiltOutlines,
  squareOf,
} from "./quilt-layout";

/** The quilt of someone's habits: a square for each day of a year, with a piece for each habit done
 *  on it. The day someone taps, or goes to with the arrow keys, is outlined. The pieces of the habit
 *  `only` stand out from the others. */
export function Quilt({ label, only = null }: { label: string; only?: string | null }) {
  const { today } = useClock();
  const { grow, lines, spacing } = useDesign();
  const styles = useStyles();
  const day = useStore(quiltDay) ?? today;
  const quilt = useView((view) => quiltOf(view, today));
  const place = useRef<HostInstance>(null);
  const [wide, setWide] = useState(quiltDrawn.wide);
  const measure = useCallback(() => {
    if (!place.current) return;
    quiltDrawn.wide = elementOf(place.current).offsetWidth;
    setWide(quiltDrawn.wide);
  }, []);
  useLayoutEffect(measure, [measure]);
  const room = wide - 2 * spacing.page;
  const top = grow(sizes.months);
  const layout = useMemo(() => (room > 0 ? layQuilt(room, top, today) : null), [room, top, today]);
  const scroller = useRef<ScrollViewInstance>(null);
  const lies = layout ? layout.width + 2 * spacing.page - wide : 0;
  const fromEnd = useRef(quiltScrolled.fromEnd);
  const starts = useMemo(() => ({ x: Math.max(0, lies - fromEnd.current), y: 0 }), [lies]);
  const at = useRef(starts.x);
  useLayoutEffect(() => {
    at.current = starts.x;
    scroller.current?.scrollTo({ x: starts.x, animated: false });
  }, [starts]);
  const scrolled = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { x } = nativeEvent.contentOffset;
    const isLaidOut = Math.abs(nativeEvent.layoutMeasurement.width - wide) < 1;
    if (!isLaidOut || Math.abs(x - at.current) < 1) return;
    at.current = x;
    fromEnd.current = Math.max(0, lies - x);
    quiltScrolled.fromEnd = fromEnd.current;
  };

  const goBy = (days: number) => {
    if (!layout) return;
    const next = addDays(day, days);
    if (next < layout.first || next > today) return;
    showQuiltDay(next, today);
    const { left, side } = squareOf(layout, next);
    const x = at.current;
    const start = left + spacing.page;
    if (start >= x && start + side <= x + wide) return;
    scroller.current?.scrollTo({ x: start < x ? left : start + side - wide, animated: false });
  };
  return (
    <View
      ref={place}
      onLayout={measure}
      accessible
      role="slider"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={layout ? daysBetween(layout.first, today) : 0}
      aria-valuenow={daysBetween(day, today)}
      aria-valuetext={quiltDayWords(quilt, day)}
      accessibilityActions={actions}
      onAccessibilityAction={({ nativeEvent }) => {
        const by = { increment: -1, decrement: 1 }[nativeEvent.actionName];
        if (by) goBy(by);
      }}
      tabIndex={0}
      onKeyDown={(event) => {
        const by = daysOfKey[event.nativeEvent.key];
        if (!by) return;
        event.preventDefault();
        goBy(by);
      }}
      style={[styles.quilt, layout && { minHeight: layout.height + lines.strong }]}
    >
      {layout ? (
        <ScrollView
          ref={scroller}
          horizontal
          aria-hidden
          tabIndex={-1}
          contentOffset={starts}
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={scrolled}
          contentContainerStyle={styles.inside}
        >
          <Days layout={layout} quilt={quilt} only={only} today={today} />
          <Outline layout={layout} day={day} />
        </ScrollView>
      ) : null}
      <FadedAtStart />
      <View {...ringedWithin()} style={styles.ring} />
    </View>
  );
}

const actions = [{ name: "increment" }, { name: "decrement" }];

const daysOfKey: Record<string, number> = {
  ArrowUp: -1,
  ArrowDown: 1,
  ArrowLeft: -7,
  ArrowRight: 7,
};

const Days = memo(function Days({
  layout,
  quilt,
  only,
  today,
}: {
  layout: QuiltLayout;
  quilt: readonly QuiltedHabit[];
  only: string | null;
  today: string;
}) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const days = useRef<HostInstance>(null);
  const outlines = useMemo(
    () =>
      quiltOutlines(layout, quilt, (piece) => {
        if (!piece) return colours.bareDay;
        const { habit, depth } = piece;
        return quiltColour(colours, habit.hue, only && habit.id !== only ? null : depth);
      }),
    [layout, quilt, only, colours],
  );
  const months = useMemo(() => monthsOver(layout, grow(sizes.betweenMonths)), [layout, grow]);
  const pick = (event: GestureResponderEvent) => {
    if (!days.current) return;
    const { x, y } = pressPoint(event);
    const { left, top } = elementOf(days.current).getBoundingClientRect();
    const day = dayUnder(layout, { x: x - left, y: y - top });
    if (day) showQuiltDay(day, today);
  };
  const { width, height } = layout;
  return (
    <Pressable ref={days} tabIndex={-1} onPress={pick} style={{ width, height }}>
      {months.map(({ name, left }) => (
        <Words key={left} kind="detail" numberOfLines={1} style={[styles.month, { left }]}>
          {name}
        </Words>
      ))}
      <View style={styles.squares}>
        <Drawing width={width} height={height} box={[width, height]}>
          {outlines.map(({ colour, isOnTop, outline }) => (
            <Path key={`${colour} ${isOnTop}`} d={outline} fill={colour} />
          ))}
        </Drawing>
      </View>
    </Pressable>
  );
});

function Outline({ layout, day }: { layout: QuiltLayout; day: string }) {
  const { lines } = useDesign();
  const styles = useStyles();
  const { left, top, side, corner } = squareOf(layout, day);
  const out = lines.strong / 2;
  const place = {
    left: left - out,
    top: top - out,
    width: side + 2 * out,
    height: side + 2 * out,
    borderRadius: corner + out,
  };
  return (
    <View style={styles.over}>
      <View style={[styles.outline, place]} />
    </View>
  );
}

function FadedAtStart() {
  const { colours, grow } = useDesign();
  return useGoesOnAside() ? <FadedEdge colour={colours.paper} width={grow(sizes.fades)} /> : null;
}

const useStyles = stylesFrom(({ colours, lines, radii, spacing }) => ({
  quilt: { marginTop: spacing.beside, marginBottom: spacing.mark },
  ring: {
    position: "absolute",
    left: 0,
    right: 0,
    top: -spacing.close,
    bottom: -spacing.close,
    borderRadius: radii.ringedRow,
    pointerEvents: "none",
  },
  inside: { paddingHorizontal: spacing.page, paddingBottom: lines.strong },
  month: { position: "absolute", top: 0 },
  squares: { position: "absolute", left: 0, top: 0, pointerEvents: "none" },
  over: { position: "absolute", left: spacing.page, top: 0, pointerEvents: "none" },
  outline: { position: "absolute", borderWidth: lines.strong, borderColor: colours.ink },
}));
