import {
  addMonths,
  countedFrom,
  countedIn,
  datesPassed,
  dayOfMonthWords,
  endingBy,
  type Repeating,
  repeatCountLimit,
  repeatUnits,
  ruleWords,
  type SeriesRule,
  type Weekday,
  waysInMonth,
  weekdayNames,
  weekdays,
  withDayTurned,
} from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { type ReactNode, useCallback, useState } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom } from "../../design/design";
import { Picture } from "../../design/picture";
import { keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { useSaidAsItChanges } from "../../frame/said-as-it-changes";
import { useClock } from "../../household/clock";
import { countWords, dateInYear } from "../../household/date-words";
import { useView } from "../../household/household-context";
import { comingWords, upperFirst } from "../../household/repeat-words";
import { type Answer, Answers, type ClosesList } from "./answers";
import { Stepper } from "./stepper";

type Asked = "unit" | "on" | "from" | "ends";

const mostTimes = 99;

/** How something repeats, put together a part at a time. It's said in words at the top, with the
 *  dates that come of it, and both change with every tap. `item` is null for a line of text, `day`
 *  is the date it's on, and `onLastDate` opens the month to pick the last date it can have. */
export function CustomRepeat({
  item,
  repeating,
  day,
  closesList,
  onPick,
  onLastDate,
  onBack,
}: {
  item: Item | null;
  repeating: Repeating;
  day: string;
  closesList: ClosesList;
  onPick: (repeating: Repeating) => void;
  onLastDate: () => void;
  onBack: () => void;
}) {
  const clock = useClock();
  const styles = useStyles();
  const [asked, setAsked] = useState<Asked | null>(null);
  const [running, setRunning] = useState<Repeating | null>(null);
  const close = useCallback(() => setAsked(null), []);
  const coming = useView((view) => {
    const history = item ? view.historyOf(item.id) : { changed: [], ticked: [] };
    return comingWords(item, history, running ?? repeating, clock);
  });
  const passed = useView((view) => (item ? datesPassed(item, view.currentOf(item, clock)) : 0));
  const { rule, fromTick } = running ?? repeating;
  const words = upperFirst(ruleWords({ rule, fromTick }));
  const said = useSaidAsItChanges(`${words}. ${coming}`);
  const withRule = (next: SeriesRule): Repeating => ({ rule: next, fromTick });
  const every = (interval: number) => withRule({ ...rule, interval });
  const times = (count: number) => withRule(endingBy(rule, { count }));
  const run = (how: (value: number) => Repeating) => (value: number | null) =>
    setRunning(value === null ? null : how(value));
  const unit = (frequency: SeriesRule["frequency"]) =>
    `${repeatUnits[frequency]}${rule.interval === 1 ? "" : "s"}`;
  const from = (isTick: boolean) => (isTick ? "the day it’s ticked" : "its date");
  const { until, count } = rule;
  const ends = until ? "on" : count ? "after" : "never";
  const answers: Record<Asked, () => Answer[]> = {
    unit: () =>
      (["daily", "weekly", "monthly", "yearly"] as const).map((frequency) => ({
        says: upperFirst(unit(frequency)),
        isSo: frequency === rule.frequency,
        pick: () => onPick(countedIn(repeating, frequency, day)),
      })),
    on: () => waysOf(rule, day).map((way) => ({ ...way, pick: () => onPick(withRule(way.rule)) })),
    from: () =>
      [false, true].map((isTick) => ({
        says: upperFirst(from(isTick)),
        isSo: isTick === fromTick,
        pick: () => onPick(countedFrom(repeating, isTick, day)),
      })),
    ends: () => [
      { says: "Never", isSo: ends === "never", pick: () => onPick(withRule(endingBy(rule, {}))) },
      {
        says: "On a date",
        isSo: ends === "on",
        pick: () => {
          onPick(withRule(endingBy(rule, { until: addMonths(day, 3) })));
          onLastDate();
        },
      },
      ...(ends === "after" || passed < repeatCountLimit
        ? [
            {
              says: "After a number of times",
              isSo: ends === "after",
              pick: () => onPick(times(Math.min(passed + 10, repeatCountLimit))),
            },
          ]
        : []),
    ],
  };
  const names: Record<Asked, string> = {
    unit: "Unit",
    on: "On",
    from: "Counts from",
    ends: "Ends",
  };
  const pill = (part: Asked, says: string) => (
    <Pressable
      role="button"
      aria-haspopup="listbox"
      aria-expanded={asked === part}
      aria-label={`${names[part]}: ${says}`}
      {...keepsCaret}
      onPress={() => setAsked(part)}
      style={[styles.pill, styles.opens]}
    >
      <Words kind="button" style={styles.says}>
        {says}
      </Words>
      <Picture icon="unfold" size={18} line="strong" />
    </Pressable>
  );
  return (
    <>
      <View style={styles.header}>
        <Pressable
          role="button"
          aria-label="Back"
          {...keepsCaret}
          onPress={onBack}
          style={styles.back}
        >
          <Picture icon="back" size={20} line="strong" />
        </Pressable>
        <View {...said} style={styles.said}>
          <Words kind="putTogether" numberOfLines={1}>
            {words}
          </Words>
          <Words kind="explanation" tone="strong" numberOfLines={1}>
            {coming}
          </Words>
        </View>
      </View>
      <View style={styles.card}>
        <Part name="Every" isFirst>
          <Stepper
            counts={`${repeatUnits[rule.frequency]}s`}
            value={rule.interval}
            least={1}
            most={mostTimes}
            onRun={run(every)}
            onPick={(interval) => onPick(every(interval))}
          />
          {pill("unit", unit(rule.frequency))}
        </Part>
        {rule.frequency === "weekly" && !fromTick ? (
          <Part name="On">
            <View style={styles.days}>
              {weekdays.map((each) => (
                <DayButton
                  key={each}
                  day={each}
                  isOn={rule.days.includes(each)}
                  onPress={() => onPick(withRule(withDayTurned(rule, each)))}
                />
              ))}
            </View>
          </Part>
        ) : null}
        {rule.frequency === "monthly" && rule.on && !fromTick ? (
          <Part name="On">{pill("on", dayOfMonthWords(rule.on))}</Part>
        ) : null}
        {item?.task ? <Part name="Counts from">{pill("from", from(fromTick))}</Part> : null}
        <Part name="Ends">
          {pill("ends", ends)}
          {until ? (
            <Pressable
              role="button"
              aria-label={`Last date: ${dateInYear(until, clock.today)}`}
              {...keepsCaret}
              onPress={onLastDate}
              style={styles.pill}
            >
              <Words kind="button">{dateInYear(until, clock.today)}</Words>
            </Pressable>
          ) : null}
          {count ? (
            <>
              <Stepper
                counts="times"
                value={count}
                least={passed + 1}
                most={Math.min(passed + mostTimes, repeatCountLimit)}
                onRun={run(times)}
                onPick={(picked) => onPick(times(picked))}
              />
              <Words kind="smallChoice">{countWords(count, "time").replace(/^\d+ /, "")}</Words>
            </>
          ) : null}
        </Part>
      </View>
      {asked ? (
        <Answers
          name={names[asked]}
          answers={answers[asked]()}
          closesList={closesList}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function Part({
  name,
  isFirst = false,
  children,
}: {
  name: string;
  isFirst?: boolean;
  children: ReactNode;
}) {
  const styles = useStyles();
  return (
    <View role="group" aria-label={name} style={[styles.part, !isFirst && styles.ruled]}>
      <Words kind="smallChoice" tone="strong" style={styles.name}>
        {name}
      </Words>
      {children}
    </View>
  );
}

function DayButton({ day, isOn, onPress }: { day: Weekday; isOn: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={weekdayNames[day]}
      aria-pressed={isOn}
      {...keepsCaret}
      onPress={onPress}
      style={[styles.day, isOn && styles.on]}
    >
      <Words kind="beside" tone={isOn ? "onInk" : "strong"}>
        {weekdayNames[day].charAt(0)}
      </Words>
    </Pressable>
  );
}

function waysOf(rule: SeriesRule, day: string): (Omit<Answer, "pick"> & { rule: SeriesRule })[] {
  const saying = (way: SeriesRule) =>
    way.frequency === "monthly" && way.on ? upperFirst(dayOfMonthWords(way.on)) : "";
  const own = saying(rule);
  const ways = waysInMonth(rule, day);
  const all = ways.some((way) => saying(way) === own) ? ways : [rule, ...ways];
  return all.map((way) => ({ says: saying(way), isSo: saying(way) === own, rule: way }));
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
  header: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: grow(44),
    marginTop: grow(-2),
    marginBottom: grow(5),
  },
  back: {
    width: grow(34),
    height: grow(44),
    alignItems: "center",
    justifyContent: "center",
  },
  said: { flex: 1, minWidth: 0 },
  card: { borderRadius: radii.message, backgroundColor: colours.card },
  part: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: grow(8),
    minHeight: grow(43),
    paddingVertical: grow(3),
    paddingLeft: spacing.edge,
    paddingRight: grow(8),
  },
  ruled: { borderTopWidth: lines.hair, borderTopColor: colours.rule },
  name: { marginRight: "auto" },
  pill: {
    minHeight: grow(36),
    maxWidth: "100%",
    justifyContent: "center",
    paddingHorizontal: grow(13),
    borderRadius: grow(18),
    backgroundColor: colours.choices,
  },
  opens: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: grow(3),
    paddingRight: spacing.row,
  },
  says: { flexShrink: 1 },
  days: { flexDirection: "row", flexShrink: 1, gap: grow(4) },
  day: {
    flexShrink: 1,
    width: grow(36),
    height: grow(36),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: grow(18),
    backgroundColor: colours.choices,
  },
  on: { backgroundColor: colours.ink },
}));
