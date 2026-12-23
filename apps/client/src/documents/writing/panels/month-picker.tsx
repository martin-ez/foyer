import { addDays, addMonths, daysIn } from "@foyer/shared/documents";
import { memo, useDeferredValue, useLayoutEffect, useRef, useState } from "react";
import {
  type HostInstance,
  Pressable,
  type Role,
  StyleSheet,
  View,
  type ViewProps,
} from "react-native";
import type { Hue } from "../../design/colours";
import { stylesFrom, useDesign } from "../../design/design";
import { Motion } from "../../design/motion";
import { elementOf, MovedView } from "../../design/moved-view";
import { Picture } from "../../design/picture";
import { paces } from "../../design/tokens";
import { clipped, inertWhen, keepsCaret, scrollsDown } from "../../design/views";
import { Words } from "../../design/words";
import { longDayWords, monthWords } from "../../household/date-words";

/** What's offered beside the month's name, faint once it's so already. */
export type Beside = { title: string; isSo: boolean; onPress: () => void };

const takesHold = 8;
const turnsPast = 0.3;
const flick = { points: 24, speed: 0.3 };
const wheelTurns = 30;
const weekdays = ["M", "T", "W", "T", "F", "S", "S"];

/** A month to pick a day in, whose name is always there. A swipe to the side turns to the month
 *  before or after, and a tap on the name lists the months. `first` and `last` are the days chosen,
 *  and `today` is in red. */
export function MonthPicker({
  first,
  last,
  today,
  hue,
  beside,
  onPick,
}: {
  first: string | null;
  last: string | null;
  today: string;
  hue: Hue;
  beside: Beside[];
  onPick: (day: string) => void;
}) {
  const styles = useStyles();
  const chosen = last ?? first;
  const [month, setMonth] = useState(`${(chosen ?? today).slice(0, 7)}-01`);
  const [seen, setSeen] = useState(chosen);
  const [listsMonths, setListsMonths] = useState(false);
  if (seen !== chosen) {
    setSeen(chosen);
    if (chosen) setMonth(`${chosen.slice(0, 7)}-01`);
  }
  const drawn = useMonthsDrawn(month);
  const { view, shift, swipes, turn } = useTurning(month, setMonth);
  const pick = useLatest(onPick);
  return (
    <View
      onKeyDown={({ nativeEvent }) => {
        const by = { PageUp: -1, PageDown: 1 }[nativeEvent.key];
        if (by) turn(by);
      }}
    >
      <View style={styles.header}>
        <Pressable
          role="button"
          aria-expanded={listsMonths}
          aria-label={`${monthWords(month)}, pick another month`}
          {...keepsCaret}
          onPress={() => setListsMonths((before) => !before)}
          style={styles.name}
        >
          <Words kind="month">{monthWords(month)}</Words>
          <Picture icon="unfold" size={16} line="strong" tone="label" />
        </Pressable>
        {beside.map(({ title, isSo, onPress }) => (
          <Pressable
            key={title}
            role="button"
            aria-disabled={isSo}
            {...keepsCaret}
            onPress={isSo ? undefined : onPress}
            style={styles.beside}
          >
            <Words kind="beside" tone={isSo ? "faint" : "ink"}>
              {title}
            </Words>
          </Pressable>
        ))}
      </View>
      {listsMonths ? (
        <Months
          month={month}
          onPick={(picked) => {
            setMonth(picked);
            setListsMonths(false);
          }}
        />
      ) : (
        <View ref={view} {...swipes} style={[styles.window, clipped, scrollsDown]}>
          <MovedView motion={shift.motion} look={shift.look}>
            {drawn.map((each) => (
              <View
                key={each}
                {...inertWhen(each !== month)}
                style={
                  each === month
                    ? null
                    : [StyleSheet.absoluteFill, each < month ? styles.before : styles.after]
                }
              >
                <Month
                  month={each}
                  first={first}
                  last={last}
                  today={today}
                  hue={hue}
                  onPick={pick}
                />
              </View>
            ))}
          </MovedView>
        </View>
      )}
    </View>
  );
}

const Month = memo(function Month({
  month,
  first,
  last,
  today,
  hue,
  onPick,
}: {
  month: string;
  first: string | null;
  last: string | null;
  today: string;
  hue: Hue;
  onPick: (day: string) => void;
}) {
  const { colours } = useDesign();
  const styles = useStyles();
  const weeks = weeksOf(month);
  const open = { backgroundColor: colours.hues[hue].open };
  return (
    <View role="grid" aria-label={monthWords(month)}>
      <View aria-hidden style={styles.week}>
        {weekdays.map((name, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: weekdays never move.
          <Words key={index} kind="fieldName" style={styles.weekday}>
            {name}
          </Words>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week.find(Boolean)} role="row" style={styles.week}>
          {week.map((day, index) => {
            // biome-ignore lint/suspicious/noArrayIndexKey: an empty day is only its place.
            if (!day) return <View key={index} style={styles.day} />;
            const isEnd = day === first || day === last;
            const isIn = first !== null && last !== null && day >= first && day <= last;
            return (
              <Pressable
                key={day}
                role={"gridcell" as Role}
                aria-label={longDayWords(day)}
                aria-selected={isEnd || isIn}
                {...keepsCaret}
                onPress={() => onPick(day)}
                style={[styles.day, weeks.length > 5 && styles.closeDay]}
              >
                {isIn && first !== last ? (
                  <View
                    style={[
                      styles.range,
                      open,
                      (day === first || index === 0) && styles.rangeStart,
                      (day === last || index === 6) && styles.rangeEnd,
                    ]}
                  />
                ) : null}
                <View style={[styles.circle, isEnd && styles.chosen]}>
                  <Words
                    kind={isEnd || day === today ? "dayChosen" : "day"}
                    tone={isEnd ? "onInk" : day === today ? "red" : day < today ? "faint" : "ink"}
                  >
                    {Number(day.slice(8))}
                  </Words>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
});

function Months({ month, onPick }: { month: string; onPick: (month: string) => void }) {
  const styles = useStyles();
  const [year, setYear] = useState(Number(month.slice(0, 4)));
  return (
    <View>
      <View style={styles.years}>
        {[-1, 1].map((by) => (
          <Pressable
            key={by}
            role="button"
            aria-label={by < 0 ? "The year before" : "The year after"}
            {...keepsCaret}
            onPress={() => setYear(year + by)}
            style={[styles.yearBy, by > 0 && styles.yearAfter]}
          >
            <Picture icon={by < 0 ? "back" : "next"} size={18} line="strong" tone="label" />
          </Pressable>
        ))}
        <Words kind="month">{year}</Words>
      </View>
      <View role={"listbox" as Role} aria-label="Month" style={styles.months}>
        {Array.from({ length: 12 }, (_, index) => {
          const each = `${year}-${String(index + 1).padStart(2, "0")}-01`;
          const isChosen = each === month;
          return (
            <Pressable
              key={each}
              role="option"
              aria-label={monthWords(each)}
              aria-selected={isChosen}
              {...keepsCaret}
              onPress={() => onPick(each)}
              style={[styles.month, isChosen && styles.chosen]}
            >
              <Words kind="choice" tone={isChosen ? "onInk" : "ink"}>
                {monthWords(each).slice(0, 3)}
              </Words>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function useMonthsDrawn(month: string): string[] {
  const readyAround = useDeferredValue<string | null>(month, null);
  if (readyAround === null) return [month];
  const around = [-1, 0, 1].map((by) => addMonths(month, by));
  const ready = [-1, 0, 1].map((by) => addMonths(readyAround, by));
  return around.filter((each) => each === month || ready.includes(each));
}

function useTurning(month: string, setMonth: (month: string) => void) {
  const view = useRef<HostInstance>(null);
  const kept = useRef<Motion>(null);
  kept.current ??= new Motion(0);
  const motion = kept.current;
  const [width, setWidth] = useState(0);
  const pull = useRef<{ x: number; at: number; holds: boolean } | null>(null);
  const wheel = useRef(0);
  const swiped = useRef(false);
  useLayoutEffect(() => {
    if (view.current) setWidth(elementOf(view.current).offsetWidth);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another month starts in its place.
  useLayoutEffect(() => motion.set(0), [motion, month]);
  const turn = (by: number) => motion.to(-by, paces.turn, () => setMonth(addMonths(month, by)));
  const letGo = (x: number, now: number) => {
    const from = pull.current;
    pull.current = null;
    if (!from?.holds) return;
    const moved = x - from.x;
    const isFlick =
      Math.abs(moved) > flick.points && Math.abs(moved) / (now - from.at) > flick.speed;
    if (isFlick || Math.abs(moved) > width * turnsPast) turn(moved < 0 ? 1 : -1);
    else motion.to(0, paces.turn);
  };
  const swipes = {
    onPointerDown: ({ nativeEvent: { pageX }, timeStamp }) => {
      swiped.current = false;
      pull.current = { x: pageX, at: timeStamp, holds: false };
    },
    onPointerMove: ({ nativeEvent: { pageX, pointerId } }) => {
      const from = pull.current;
      if (!from) return;
      const moved = pageX - from.x;
      if (!from.holds && Math.abs(moved) < takesHold) return;
      if (!from.holds) {
        from.holds = true;
        swiped.current = true;
        if (view.current) elementOf(view.current).setPointerCapture(pointerId);
      }
      motion.set(Math.max(-1, Math.min(1, moved / (width || 1))));
    },
    onPointerUp: ({ nativeEvent: { pageX }, timeStamp }) => letGo(pageX, timeStamp),
    onPointerCancel: ({ nativeEvent: { pageX }, timeStamp }) => letGo(pageX, timeStamp),
    onClickCapture: (event: { stopPropagation: () => void }) => {
      if (swiped.current) event.stopPropagation();
    },
    onWheel: ({ deltaX }: { deltaX: number }) => {
      wheel.current += deltaX;
      if (Math.abs(wheel.current) < wheelTurns || motion.value !== 0) return;
      turn(wheel.current > 0 ? 1 : -1);
      wheel.current = 0;
    },
  } as ViewProps;
  const shift = { motion, look: { translateX: { at: [-1, 1], is: [-width, width] } } };
  return { view, shift, swipes, turn };
}

function weeksOf(month: string): (string | null)[][] {
  const first = new Date(`${month}T00:00:00Z`).getUTCDay();
  const before = Array.from({ length: (first + 6) % 7 }, () => null);
  const days = Array.from({ length: daysIn(month.slice(0, 7)) }, (_, by) => addDays(month, by));
  const all = [...before, ...days];
  while (all.length % 7 !== 0) all.push(null);
  return Array.from({ length: all.length / 7 }, (_, week) => all.slice(week * 7, week * 7 + 7));
}

function useLatest(call: (day: string) => void): (day: string) => void {
  const latest = useRef(call);
  latest.current = call;
  return useRef((day: string) => latest.current(day)).current;
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: grow(36),
    paddingLeft: grow(8),
  },
  name: {
    flexDirection: "row",
    alignItems: "center",
    gap: grow(4),
    height: "100%",
    marginRight: "auto",
  },
  beside: { height: "100%", justifyContent: "center", paddingHorizontal: grow(10) },
  window: { minHeight: grow(164) },
  before: { left: "-100%", right: "100%" },
  after: { left: "100%", right: "-100%" },
  week: { flexDirection: "row" },
  weekday: { flex: 1, textAlign: "center" },
  day: { flex: 1, height: grow(31), alignItems: "center", justifyContent: "center" },
  closeDay: { height: grow(27) },
  circle: {
    minWidth: grow(28),
    height: grow(28),
    alignItems: "center",
    borderRadius: grow(14),
  },
  chosen: { backgroundColor: colours.ink },
  range: { position: "absolute", left: 0, right: 0, height: grow(28) },
  rangeStart: { borderTopLeftRadius: grow(14), borderBottomLeftRadius: grow(14) },
  rangeEnd: { borderTopRightRadius: grow(14), borderBottomRightRadius: grow(14) },
  years: { height: grow(32), alignItems: "center", justifyContent: "center" },
  yearBy: {
    position: "absolute",
    left: 0,
    width: grow(44),
    height: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  yearAfter: { left: "auto", right: 0 },
  months: { flexDirection: "row", flexWrap: "wrap", gap: spacing.close },
  month: {
    flexBasis: "22%",
    flexGrow: 1,
    height: grow(42),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.row,
    backgroundColor: colours.card,
  },
}));
