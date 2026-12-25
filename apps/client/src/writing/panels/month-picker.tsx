import { addDays, addMonths, daysIn } from "@foyer/shared";
import { memo, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { type HostInstance, Pressable, StyleSheet, View } from "react-native";
import { Choice, ChoiceGroup } from "../../design/choices";
import type { Hue } from "../../design/colours";
import { stylesFrom, useDesign } from "../../design/design";
import { focusOn, hasFocusIn } from "../../design/focus";
import { elementOf, MovedView } from "../../design/moved-view";
import { Picture } from "../../design/picture";
import { useAround, useTurning } from "../../design/turning";
import { clipped, inertWhen, keepsCaret, ringed, scrollsDown } from "../../design/views";
import { Words } from "../../design/words";
import { longDayWords, monthWords } from "../../household/date-words";
import { useMonthInPanel } from "../editor-context";

/** What's offered beside the month's name, faint once it's so already. */
export type Beside = { title: string; isSo: boolean; onPress: () => void };

const weekdays = ["M", "T", "W", "T", "F", "S", "S"];

type Picker = {
  first: string | null;
  last: string | null;
  least?: string;
  today: string;
  hue: Hue;
  beside: Beside[];
  onPick: (day: string) => void;
};

/** A `MonthPicker` in a panel, which stays on its month when the panel changes places, from the
 *  keyboard's to a card over the page. */
export function MonthInPanel(props: Picker) {
  const { startsAt, turnedTo } = useMonthInPanel();
  return <MonthPicker {...props} startsAt={startsAt} onShown={turnedTo} />;
}

/** A month to pick a day in, turned by a swipe, the wheel or a tap on its name. `first` and `last`
 *  are the days chosen, `least` the first that can be, and `today` is in red. It starts at `startsAt`,
 *  or else at the days chosen, and `onShown` hears which month it's on. */
export function MonthPicker({
  first,
  last,
  least = "",
  today,
  hue,
  beside,
  onPick,
  startsAt,
  onShown,
}: Picker & { startsAt?: string | undefined; onShown?: (month: string) => void }) {
  const styles = useStyles();
  const chosen = last ?? first;
  const [month, setMonth] = useState(startsAt ?? monthOf(chosen ?? today));
  const [seen, setSeen] = useState(chosen);
  const [listsMonths, setListsMonths] = useState(false);
  if (seen !== chosen) {
    setSeen(chosen);
    if (chosen) setMonth(monthOf(chosen));
  }
  const shown = useEffectEvent((now: string) => onShown?.(now));
  useEffect(() => shown(month), [month]);
  const drawn = useAround(month, addMonths);
  const picker = useRef<HostInstance>(null);
  const name = useRef<HostInstance>(null);
  const dayViews = useRef(new Map<string, HostInstance>()).current;
  const focusNext = useFocusNext();
  const turned = (by: number) => {
    const next = addMonths(month, by);
    const [focused] = [...dayViews].find(([, view]) => hasFocusIn(elementOf(view))) ?? [];
    if (focused) {
      const same = addMonths(focused, by);
      const day = same < least ? least : same;
      focusNext(() => (monthOf(day) === next ? dayViews.get(day) : name.current));
    }
    setMonth(next);
  };
  const { follow, shift, swipes, turn } = useTurning(month, turned, { byWheel: true });
  const pick = useLatest(onPick);
  return (
    <View
      ref={picker}
      onKeyDown={({ nativeEvent }) => {
        const by = { PageUp: -1, PageDown: 1 }[nativeEvent.key];
        if (by) turn(by);
      }}
    >
      <View style={styles.header}>
        <Pressable
          ref={name}
          role="button"
          aria-expanded={listsMonths}
          aria-label={`${monthWords(month)}, pick another month`}
          {...keepsCaret}
          onPress={() => setListsMonths((before) => !before)}
          style={styles.name}
        >
          <Words kind="month" style={styles.nameWords}>
            {monthWords(month)}
          </Words>
          <Picture icon="unfold" size={16} line="strong" tone="label" />
        </Pressable>
        <View style={styles.besideName}>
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
      </View>
      {listsMonths ? (
        <Months
          month={month}
          onPick={(picked) => {
            if (picker.current && hasFocusIn(elementOf(picker.current))) {
              focusNext(() => name.current);
            }
            setMonth(picked);
            setListsMonths(false);
          }}
        />
      ) : (
        <View ref={follow} {...swipes} style={[styles.window, clipped, scrollsDown]}>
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
                  least={least}
                  today={today}
                  hue={hue}
                  dayViews={dayViews}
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
  least,
  today,
  hue,
  dayViews,
  onPick,
}: {
  month: string;
  first: string | null;
  last: string | null;
  least: string;
  today: string;
  hue: Hue;
  dayViews: Map<string, HostInstance>;
  onPick: (day: string) => void;
}) {
  const { colours } = useDesign();
  const styles = useStyles();
  const weeks = weeksOf(month);
  const open = { backgroundColor: colours.hues[hue].open };
  return (
    <ChoiceGroup role="grid" name={monthWords(month)}>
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
            const isTooEarly = day < least;
            const isIn = first !== null && last !== null && day >= first && day <= last;
            return (
              <Choice
                key={day}
                ref={(view) => {
                  if (view) dayViews.set(day, view);
                  return () => void dayViews.delete(day);
                }}
                {...keepsCaret}
                role="gridcell"
                aria-label={longDayWords(day)}
                aria-current={day === today ? "date" : undefined}
                isPicked={isEnd || isIn}
                disabled={isTooEarly}
                onPick={() => onPick(day)}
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
                <View {...ringed({ close: true })} style={[styles.circle, isEnd && styles.chosen]}>
                  <Words
                    kind={isEnd || day === today ? "dayChosen" : "day"}
                    tone={
                      isEnd
                        ? "onInk"
                        : day === today
                          ? "red"
                          : day < today || isTooEarly
                            ? "faint"
                            : "ink"
                    }
                  >
                    {Number(day.slice(8))}
                  </Words>
                </View>
              </Choice>
            );
          })}
        </View>
      ))}
    </ChoiceGroup>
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
      <ChoiceGroup role="listbox" name="Month" style={styles.months}>
        {Array.from({ length: 12 }, (_, index) => {
          const each = `${year}-${String(index + 1).padStart(2, "0")}-01`;
          const isChosen = each === month;
          return (
            <Choice
              key={each}
              {...keepsCaret}
              role="option"
              aria-label={monthWords(each)}
              isPicked={isChosen}
              onPick={() => onPick(each)}
              style={[styles.month, isChosen && styles.chosen]}
            >
              <Words kind="choice" tone={isChosen ? "onInk" : "ink"}>
                {monthWords(each).slice(0, 3)}
              </Words>
            </Choice>
          );
        })}
      </ChoiceGroup>
    </View>
  );
}

function weeksOf(month: string): (string | null)[][] {
  const first = new Date(`${month}T00:00:00Z`).getUTCDay();
  const before = Array.from({ length: (first + 6) % 7 }, () => null);
  const days = Array.from({ length: daysIn(month.slice(0, 7)) }, (_, by) => addDays(month, by));
  const all = [...before, ...days];
  while (all.length % 7 !== 0) all.push(null);
  return Array.from({ length: all.length / 7 }, (_, week) => all.slice(week * 7, week * 7 + 7));
}

function monthOf(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

function useFocusNext(): (find: () => HostInstance | null | undefined) => void {
  const finds = useRef<(() => HostInstance | null | undefined) | null>(null);
  useLayoutEffect(() => {
    const view = finds.current?.();
    finds.current = null;
    if (view) focusOn(elementOf(view));
  });
  return (find) => {
    finds.current = find;
  };
}

function useLatest(call: (day: string) => void): (day: string) => void {
  const latest = useRef(call);
  latest.current = call;
  return useRef((day: string) => latest.current(day)).current;
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    paddingLeft: grow(8),
  },
  name: {
    flexDirection: "row",
    alignItems: "center",
    gap: grow(4),
    minHeight: grow(36),
    maxWidth: "100%",
  },
  nameWords: { flexShrink: 1 },
  besideName: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    maxWidth: "100%",
    marginLeft: "auto",
  },
  beside: { height: grow(36), justifyContent: "center", paddingHorizontal: grow(10) },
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
