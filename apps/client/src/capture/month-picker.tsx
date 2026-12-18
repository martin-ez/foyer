import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  type GestureResponderEvent,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { outMilliseconds } from "../calendar/calendar-moves";
import { countsByDay, describeCounts } from "../calendar/day-stickers";
import { Button } from "../design/buttons";
import { letGo, moveAt, useReduceMotion } from "../design/motion";
import { HandRing, Picture } from "../design/pictures";
import { clipped, text, textState } from "../design/styles";
import { colours, lines, paces, radii, sizes, spacing, travelPace } from "../design/tokens";
import { describeDay, describeMonth, monthOf } from "../page/calendar-date";
import { pullAfterPoints } from "../page/paper-pull";
import { ignoreTheClickAfterASwipe } from "../shell/click-after-swipe";
import { useHousehold } from "../shell/household";
import { pulledAway } from "../shell/sheet-place";
import { Arrows } from "../shell/title-row";
import {
  dotsForDay,
  dotsForMonth,
  monthGrid,
  monthsOf,
  openingMonth,
  shortMonth,
  stepShown,
  weekdayLetters,
} from "./when-picking";

const useNativeDriver = Platform.OS !== "web";

/** How much is on each day, by its date, as `countsByDay` gives it. */
export type DayCounts = ReadonlyMap<string, { tasks: number; events: number }>;

/** How much the household has on each day, for the month's dots. */
export function useDayCounts(): DayCounts {
  const { state } = useHousehold();
  return useMemo(
    () => countsByDay(state.items.values(), state.stickers.values()),
    [state.items, state.stickers],
  );
}

type Zooming = { way: "out" | "in"; month: string };

type Turning = { phase: "rest" | "held" | "out" | "in"; steps: number; heldAt: number };

/** Foyer's own month to pick a day from: past days lighter, today ringed, the day `picked` filled
 *  and a dot for each thing on a day. A swipe or the arrows turn the month; its name, or a pinch,
 *  goes out to the year's twelve months, where a tap grows back into one; Today comes back. */
export function MonthPicker({
  picked,
  today,
  counts,
  earliest = "",
  onPick,
}: {
  picked: string;
  today: string;
  counts: DayCounts;
  /** Days before it are lighter and can't be picked. */
  earliest?: string;
  onPick: (date: string) => void;
}) {
  const reduceMotion = useReduceMotion();
  const [shown, setShown] = useState(() => openingMonth(picked, today));
  const [zooming, setZooming] = useState<Zooming | null>(null);
  const [inked, setInked] = useState<string | null>(null);
  const [fingered, setFingered] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [along] = useState(() => new Animated.Value(0));
  const [out] = useState(() => new Animated.Value(0));
  const turning = useRef<Turning>({ phase: "rest", steps: 0, heldAt: 0 });
  const arriving = useRef<1 | -1 | null>(null);
  const waiting = useRef(0);
  const inYear = shown.length === 4;
  const thisMonth = monthOf(today);
  const dissolves = reduceMotion && !fingered;

  const lastPicked = useRef(picked);
  useEffect(() => {
    if (picked === lastPicked.current) return;
    lastPicked.current = picked;
    if (picked !== "" && !inYear && monthOf(picked) !== shown) setShown(monthOf(picked));
  }, [picked, inYear, shown]);

  const turn = (steps: number) => {
    const state = turning.current;
    const way = steps > 0 ? 1 : -1;
    if (zooming) waiting.current += steps;
    if (steps === 0 || zooming) return;
    if (state.phase === "out") {
      state.steps += steps;
      return;
    }
    const from = state.phase === "held" ? state.heldAt : 0;
    state.phase = "out";
    state.steps = steps;
    along.stopAnimation();
    const pace = { ...paces.alongOut, duration: outMilliseconds(-way * from) };
    moveAt(along, -way, pace, useNativeDriver).start(({ finished }) => {
      if (!finished || state.phase !== "out") return;
      state.phase = "in";
      arriving.current = way;
      setShown((now) => stepShown(now, state.steps));
    });
  };

  useLayoutEffect(() => {
    const way = arriving.current;
    if (way === null || shown === "") return;
    arriving.current = null;
    along.setValue(way);
    moveAt(along, 0, paces.alongIn, useNativeDriver).start(({ finished }) => {
      if (!finished || turning.current.phase !== "in") return;
      turning.current.phase = "rest";
      setFingered(false);
    });
  }, [shown, along]);

  const zoomTo = (way: "out" | "in", month: string) => {
    along.stopAnimation();
    along.setValue(0);
    turning.current.phase = "rest";
    out.setValue(way === "out" ? 0 : 1);
    setZooming({ way, month });
    setShown(way === "out" ? month.slice(0, 4) : month);
    moveAt(out, way === "out" ? 1 : 0, travelPace("in", reduceMotion), useNativeDriver).start(
      ({ finished }) => {
        if (!finished) return;
        setZooming(null);
        setInked(null);
      },
    );
  };

  const growInto = (month: string) => {
    if (zooming) return;
    setInked(month);
    setTimeout(() => zoomTo("in", month), paces.touch.duration);
  };

  const goToday = () => {
    if (inYear) growInto(thisMonth);
    else turn(monthsBetween(shown, thisMonth));
  };

  const latest = useRef({ turn, zoomTo, inYear, shown, zooming });
  latest.current = { turn, zoomTo, inYear, shown, zooming };
  useEffect(() => {
    if (zooming || waiting.current === 0) return;
    const steps = waiting.current;
    waiting.current = 0;
    latest.current.turn(steps);
  }, [zooming]);
  const swipes = useMemo(() => {
    let pinchedFrom = 0;
    const share = (dx: number) => (box.width > 0 ? dx / box.width : 0);
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy, numberActiveTouches }) =>
        numberActiveTouches === 2 ||
        (Math.abs(dx) > pullAfterPoints && Math.abs(dx) > Math.abs(dy)),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        pinchedFrom = 0;
      },
      onPanResponderMove: (event, { dx, numberActiveTouches }) => {
        const { inYear, shown, zooming, zoomTo } = latest.current;
        if (numberActiveTouches === 2) {
          const apart = fingersApart(event);
          if (pinchedFrom === 0) pinchedFrom = apart;
          else if (!inYear && !zooming && apart < pinchedFrom * sizes.whenPicker.pinch) {
            pinchedFrom = Number.POSITIVE_INFINITY;
            zoomTo("out", shown);
          }
          return;
        }
        const turn = turning.current;
        if (zooming || turn.phase === "out" || pinchedFrom !== 0) return;
        along.stopAnimation();
        if (turn.phase !== "held") setFingered(true);
        turn.phase = "held";
        turn.heldAt = share(dx);
        along.setValue(turn.heldAt);
      },
      onPanResponderRelease: (_, { dx, vx }) => {
        const turn = turning.current;
        if (turn.phase !== "held") return;
        ignoreTheClickAfterASwipe();
        if (pulledAway(Math.abs(dx), box.width, Math.sign(dx) * vx)) {
          latest.current.turn(dx < 0 ? 1 : -1);
          return;
        }
        letGo(along, 0, share(vx * 1000), useNativeDriver).start(({ finished }) => {
          if (!finished || turning.current.phase !== "held") return;
          turning.current.phase = "rest";
          setFingered(false);
        });
      },
      onPanResponderTerminate: () => {
        if (turning.current.phase !== "held") return;
        moveAt(along, 0, paces.settle, useNativeDriver).start(() => {
          turning.current.phase = "rest";
          setFingered(false);
        });
      },
    });
  }, [box.width, along]);

  const slid = dissolves
    ? { opacity: along.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }) }
    : {
        transform: [
          {
            translateX: along.interpolate({
              inputRange: [-1, 1],
              outputRange: [-box.width, box.width],
            }),
          },
        ],
      };
  const cell = yearCell(zooming?.month ?? thisMonth, box.width);
  const monthZoomed = reduceMotion
    ? { opacity: out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }
    : {
        opacity: out.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.3, 0] }),
        transform: [
          { translateX: out.interpolate({ inputRange: [0, 1], outputRange: [0, cell.x] }) },
          { translateY: out.interpolate({ inputRange: [0, 1], outputRange: [0, cell.y] }) },
          { scale: out.interpolate({ inputRange: [0, 1], outputRange: [1, cell.scale] }) },
        ],
      };
  const yearZoomed = reduceMotion
    ? { opacity: out }
    : {
        opacity: out,
        transform: [
          {
            scale: out.interpolate({ inputRange: [0, 1], outputRange: [yearGrowth, 1] }),
          },
        ],
      };

  const monthShown = zooming ? zooming.month : inYear ? null : shown;
  const yearShown = zooming ? zooming.month.slice(0, 4) : inYear ? shown : null;
  const away = inYear ? shown !== today.slice(0, 4) : shown !== thisMonth;

  return (
    <View style={styles.picker}>
      <View style={styles.head}>
        {inYear ? (
          <Text style={[text.pickerHeading, textState.alert]} role="heading">
            {shown}
          </Text>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${describeMonth(shown)}: show the year`}
            onPress={() => zoomTo("out", shown)}
            style={styles.monthName}
          >
            <Text style={[text.pickerHeading, textState.alert]}>{describeMonth(shown)}</Text>
            <Picture picture="down" size={sizes.whenPicker.chevron} colour={colours.red} />
          </Pressable>
        )}
        <View style={styles.headEnd}>
          {away ? <Button title="Today" look="link" small onPress={goToday} /> : null}
          <Arrows unit={inYear ? "year" : "month"} onStep={turn} />
        </View>
      </View>
      <View
        style={styles.body}
        onLayout={({ nativeEvent }) =>
          setBox({ width: nativeEvent.layout.width, height: nativeEvent.layout.height })
        }
        {...swipes.panHandlers}
      >
        {yearShown ? (
          <Animated.View
            style={[styles.layer, zooming ? yearZoomed : slid]}
            pointerEvents={zooming ? "none" : "auto"}
          >
            <YearMonths
              year={Number(yearShown)}
              thisMonth={thisMonth}
              counts={counts}
              inked={inked}
              onOpen={growInto}
            />
          </Animated.View>
        ) : null}
        {monthShown ? (
          <Animated.View
            style={[styles.layer, zooming ? monthZoomed : slid]}
            pointerEvents={zooming ? "none" : "auto"}
          >
            <MonthDays
              month={monthShown}
              picked={picked}
              today={today}
              counts={counts}
              earliest={earliest}
              onPick={onPick}
            />
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

function MonthDays({
  month,
  picked,
  today,
  counts,
  earliest,
  onPick,
}: {
  month: string;
  picked: string;
  today: string;
  counts: DayCounts;
  earliest: string;
  onPick: (date: string) => void;
}) {
  const letters = useMemo(() => weekdayLetters(), []);
  return (
    <View>
      <View style={styles.week} aria-hidden>
        {letters.map((letter, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the weekdays never change order.
          <Text key={index} style={[text.pickerWeekday, styles.letter]}>
            {letter}
          </Text>
        ))}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={describeMonth(month)}>
        {monthGrid(month).map((week) => (
          <View key={week.find((day) => day !== null) ?? ""} style={styles.week}>
            {week.map((day, index) =>
              day === null ? (
                // biome-ignore lint/suspicious/noArrayIndexKey: an empty day only holds its place.
                <View key={index} style={styles.day} />
              ) : (
                <Day
                  key={day}
                  date={day}
                  picked={day === picked}
                  past={day < today}
                  before={day < earliest}
                  today={day === today}
                  counts={counts.get(day)}
                  onPick={() => onPick(day)}
                />
              ),
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

function Day({
  date,
  picked,
  past,
  before,
  today,
  counts,
  onPick,
}: {
  date: string;
  picked: boolean;
  past: boolean;
  /** Before the earliest day that can be picked. */
  before: boolean;
  today: boolean;
  counts?: { tasks: number; events: number };
  onPick: () => void;
}) {
  const said = counts ? describeCounts(counts) : [];
  const dots = dotsForDay(counts ? counts.tasks + counts.events : 0);
  return (
    <Pressable
      accessibilityRole="radio"
      aria-checked={picked}
      accessibilityLabel={[describeDay(date), ...said].join(", ")}
      disabled={before}
      onPress={onPick}
      style={styles.day}
    >
      {picked ? <Inked /> : null}
      {today && !picked ? (
        <Ringed width={sizes.whenPicker.ring} height={sizes.whenPicker.ring} />
      ) : null}
      <Text
        style={[
          text.pickerDay,
          past || before ? textState.past : null,
          today ? textState.alert : null,
          picked ? textState.reversed : null,
        ]}
      >
        {Number(date.slice(8))}
      </Text>
      <Dots count={dots} colour={picked ? colours.sticker : colours.faint} under />
    </Pressable>
  );
}

function YearMonths({
  year,
  thisMonth,
  counts,
  inked,
  onOpen,
}: {
  year: number;
  thisMonth: string;
  counts: DayCounts;
  inked: string | null;
  onOpen: (month: string) => void;
}) {
  const byMonth = useMemo(() => {
    const totals = new Map<string, { tasks: number; events: number }>();
    for (const [date, { tasks, events }] of counts) {
      const month = date.slice(0, 7);
      const total = totals.get(month) ?? { tasks: 0, events: 0 };
      totals.set(month, { tasks: total.tasks + tasks, events: total.events + events });
    }
    return totals;
  }, [counts]);
  const months = monthsOf(year);
  return (
    <View style={styles.year}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={styles.months}>
          {months.slice(row * 4, row * 4 + 4).map((month) => {
            const chosen = month === inked;
            const current = month === thisMonth;
            const total = byMonth.get(month) ?? { tasks: 0, events: 0 };
            return (
              <Pressable
                key={month}
                accessibilityRole="button"
                accessibilityLabel={[describeMonth(month), ...describeCounts(total)].join(", ")}
                onPress={() => onOpen(month)}
                style={styles.month}
              >
                {chosen ? <Inked /> : null}
                {current && !chosen ? (
                  <Ringed
                    width={sizes.whenPicker.monthRing.width}
                    height={sizes.whenPicker.monthRing.height}
                  />
                ) : null}
                <Text
                  style={[
                    text.pickerMonth,
                    month < thisMonth ? textState.past : null,
                    current ? textState.alert : null,
                    chosen ? textState.reversed : null,
                  ]}
                >
                  {shortMonth(month)}
                </Text>
                <Dots
                  count={dotsForMonth(total.tasks + total.events)}
                  colour={chosen ? colours.sticker : colours.faint}
                />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Ringed({ width, height }: { width: number; height: number }) {
  return (
    <View style={styles.ring}>
      <View style={{ width, height }}>
        <HandRing width={width} height={height} colour={colours.red} />
      </View>
    </View>
  );
}

function Inked() {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const inking = moveAt(opacity, 1, paces.touch, useNativeDriver);
    inking.start();
    return () => inking.stop();
  }, [opacity]);
  return <Animated.View style={[styles.inked, { opacity }]} />;
}

function Dots({
  count,
  colour,
  under = false,
}: {
  count: number;
  colour: string;
  under?: boolean;
}) {
  if (count === 0) return null;
  return (
    <View style={under ? styles.dotsUnder : styles.dots} aria-hidden>
      {Array.from({ length: count }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: dots are all alike.
        <View key={index} style={[styles.dot, { backgroundColor: colour }]} />
      ))}
    </View>
  );
}

function fingersApart({ nativeEvent }: GestureResponderEvent): number {
  const [first, second] = nativeEvent.touches;
  if (!first || !second) return 0;
  return Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY);
}

function monthsBetween(from: string, to: string): number {
  const [fromYear = 0, fromMonth = 0] = from.split("-").map(Number);
  const [toYear = 0, toMonth = 0] = to.split("-").map(Number);
  return (toYear - fromYear) * 12 + toMonth - fromMonth;
}

const { day, month: square, monthGap, dot, dotGap, weekdays } = sizes.whenPicker;

const yearGrowth = 1.08;

function yearCell(month: string, width: number) {
  const index = Number(month.slice(5)) - 1;
  const column = index % 4;
  const row = Math.floor(index / 4);
  const cellWidth = (width - 3 * monthGap) / 4;
  const middle = { x: width / 2, y: monthHeight / 2 };
  return {
    x: column * (cellWidth + monthGap) + cellWidth / 2 - middle.x,
    y: row * (square + monthGap) + square / 2 - middle.y,
    scale: width > 0 ? cellWidth / width : 1,
  };
}

const monthHeight = weekdays + 6 * day;

const styles = StyleSheet.create({
  picker: { gap: spacing.extraSmall },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  monthName: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.extraSmall,
    minHeight: sizes.touchTarget,
  },
  headEnd: { flexDirection: "row", alignItems: "center" },
  body: { height: monthHeight, ...clipped, userSelect: "none" },
  layer: { position: "absolute", left: 0, right: 0, top: 0 },
  week: { flexDirection: "row" },
  letter: { flex: 1, textAlign: "center", height: weekdays },
  day: { flex: 1, height: day, alignItems: "center", justifyContent: "center" },
  ring: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  inked: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colours.black,
    borderRadius: radii.picked,
  },
  year: { gap: monthGap },
  months: { flexDirection: "row", gap: monthGap },
  month: {
    flex: 1,
    height: square,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.picked,
    borderColor: colours.rule,
    borderWidth: lines.hairline,
  },
  dots: { flexDirection: "row", gap: dotGap, marginTop: spacing.extraSmall },
  dotsUnder: {
    position: "absolute",
    bottom: dotGap,
    flexDirection: "row",
    gap: dotGap,
  },
  dot: { width: dot, height: dot, borderRadius: radii.round },
});
