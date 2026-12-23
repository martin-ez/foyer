import { addMonths } from "@foyer/shared/documents";
import { memo, use, useDeferredValue, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, useWindowDimensions, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Drawing } from "../design/drawing";
import { elementOf } from "../design/moved-view";
import { hatched, onlyShown } from "../design/only-shown";
import { useAround, useTurning } from "../design/turning";
import { clipped, opensWithEnter } from "../design/views";
import { Words } from "../design/words";
import { useColumn } from "../frame/column";
import { useFrame } from "../frame/frame-context";
import { PagePartsContext } from "../frame/parts";
import { useStore } from "../frame/store";
import { TurnButtons, TurningPage } from "../frame/turning-page";
import { calendarMonth, firstOf } from "../household/calendar-month";
import { useClock } from "../household/clock";
import { countWords, longDayWords, monthName } from "../household/date-words";
import { isSame, useView } from "../household/household-context";
import { type Bar, type MonthDay, type MonthWeek, monthFacts } from "./month-facts";
import { namesThatFit } from "./month-layout";

const weekdays = ["M", "T", "W", "T", "F", "S", "S"];

/** The calendar: a month that fills the screen, with what's on each of its days. A swipe or an arrow
 *  turns to the month before or after, and a tap on a day opens it. */
export function MonthPage() {
  const { today } = useClock();
  const thisMonth = firstOf(today);
  const month = useDeferredValue(useStore(calendarMonth) ?? thisMonth);
  const show = (next: string) => calendarMonth.set(next === thisMonth ? null : next);
  const turning = useTurning(month, (by) => show(addMonths(month, by)));
  const sheets = useAround(month, addMonths);
  const goToday = () => {
    const by = [-1, 1].find((each) => addMonths(month, each) === thisMonth);
    if (by) turning.turn(by);
    else show(thisMonth);
  };
  return (
    <TurningPage
      seed="cal"
      hue="calendar"
      at={month}
      sheets={sheets.map((id) => ({ id, ...monthName(id, today) }))}
      turning={turning}
      isWhole
      buttons={
        <TurnButtons
          before="The month before"
          after="The month after"
          onTurn={turning.turn}
          onToday={month === thisMonth ? null : goToday}
        />
      }
    >
      {(id) => <Month month={id} />}
    </TurningPage>
  );
}

const largeText = 1.2;

const Month = memo(function Month({ month }: { month: string }) {
  const clock = useClock();
  const styles = useStyles();
  const { edges, sizes, spacing, text, grow, scale } = useDesign();
  const { height: whole } = useWindowDimensions();
  const height = useColumn()?.height ?? whole;
  const weeks = useView(({ asPlanned }) => monthFacts(asPlanned, clock, month));
  const title = edges.top + sizes.bar + sizes.underBar + Number(text.placeTitle.lineHeight);
  const top = title + spacing.heading - grow(aboveWeekdays) + grow(weekdaysTall);
  const room = height - top - edges.bottom - grow(underMonth);
  const tall = Math.max(grow(shortestWeek), Math.floor(room / weeks.length));
  return (
    <View style={styles.month}>
      <View aria-hidden style={styles.weekdays}>
        {weekdays.map((name, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: weekdays never move.
          <Words key={index} kind="fieldName" style={styles.weekday}>
            {name}
          </Words>
        ))}
      </View>
      {weeks.map((week) => (
        <Week
          key={week.days[0]?.day}
          week={week}
          tall={tall}
          today={clock.today}
          showsNames={scale < largeText}
        />
      ))}
    </View>
  );
});

type WeekProps = {
  week: MonthWeek;
  /** How tall it is. */
  tall: number;
  today: string;
  /** Large text leaves no room for names, which are counted instead. */
  showsNames: boolean;
};

const Week = memo(function Week({ week, tall, today, showsNames }: WeekProps) {
  const styles = useStyles();
  const row = useRef<HostInstance>(null);
  return (
    <View ref={row} style={[styles.week, { height: tall }]}>
      {week.days.map((day) => (
        <Day key={day.day} day={day} row={row} tall={tall} today={today} showsNames={showsNames} />
      ))}
      <View aria-hidden style={[styles.bars, clipped]}>
        {week.bars.map((bar) => (
          <BarOf key={bar.place} bar={bar} />
        ))}
      </View>
    </View>
  );
}, isSame);

function Day({
  day: { day, isInMonth, lanes, names, toDo },
  row,
  tall,
  today,
  showsNames,
}: {
  day: MonthDay;
  row: { readonly current: HostInstance | null };
} & Omit<WeekProps, "week">) {
  const { open: openPage, prepare } = useFrame();
  const { rows } = use(PagePartsContext);
  const { grow } = useDesign();
  const styles = useStyles();
  const opens = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    rows.set(day, {
      id: day,
      get row() {
        return row.current && elementOf(row.current);
      },
      get opens() {
        return opens.current && elementOf(opens.current);
      },
      mark: null,
      name: null,
      standsApart: true,
    });
    return () => {
      rows.delete(day);
    };
  }, [rows, day, row]);
  const taken = aboveNames + lanes * laneTall + (toDo > 0 ? countTall : 0);
  const room = Math.floor((tall - grow(taken)) / grow(nameTall));
  const shown = showsNames ? namesThatFit(names.length, room) : 0;
  const more = names.length - shown;
  const open = () => openPage(day, "row");
  return (
    <Pressable
      ref={opens}
      role="link"
      aria-label={[
        longDayWords(day),
        day === today ? "today" : "",
        countWords(names.length, "event"),
        toDo > 0 ? `${toDo} to do` : "",
      ]
        .filter(Boolean)
        .join(", ")}
      onPressIn={() => prepare(day, "row")}
      onPress={open}
      {...opensWithEnter(open)}
      style={[styles.day, clipped, !isInMonth && styles.outside]}
    >
      <View style={styles.number}>
        <Words kind="monthDay" tone={day < today ? "past" : "ink"}>
          {Number(day.slice(8))}
        </Words>
        {day === today ? <TodayCircle /> : null}
      </View>
      <View style={{ height: grow(lanes * laneTall) }} />
      {names.slice(0, shown).map((named) => (
        <NameIn key={named.place} named={named} />
      ))}
      {more > 0 ? (
        <Words kind="inDay" tone="label" numberOfLines={1} style={styles.more}>
          {`+${more}`}
        </Words>
      ) : null}
      {toDo > 0 ? (
        <View style={styles.count}>
          <View style={styles.ring} />
          <Words kind="fieldName">{toDo}</Words>
        </View>
      ) : null}
    </Pressable>
  );
}

function NameIn({
  named: { name, hue, hasTime, isDone, isToCome },
}: {
  named: MonthDay["names"][number];
}) {
  const { colours } = useDesign();
  const styles = useStyles();
  const own = hue && colours.hues[hue];
  const timed = own ? { borderLeftColor: own.own } : styles.timedElsewhere;
  const alone = own ? [styles.alone, { backgroundColor: own.block }] : styles.aloneElsewhere;
  return (
    <View style={[styles.name, clipped, hasTime ? timed : alone, isToCome && styles.toCome]}>
      <Words
        kind="inDay"
        tone={!name ? "faint" : hasTime && !own ? "label" : "ink"}
        numberOfLines={1}
        style={[styles.unbroken, isDone && styles.done]}
      >
        {name || "No name"}
      </Words>
    </View>
  );
}

function BarOf({ bar }: { bar: Bar }) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const own = bar.hue && colours.hues[bar.hue];
  const { before, after } = bar.goesOn;
  const [left, right] = [before ? 0 : grow(3), after ? 0 : grow(3)];
  return (
    <View
      style={[
        styles.bar,
        clipped,
        {
          left: `calc(${(bar.from / 7) * 100}% + ${left}px)`,
          right: `calc(${((6 - bar.to) / 7) * 100}% + ${right}px)`,
          top: grow(barsFrom + bar.lane * laneTall),
        },
        own
          ? { borderColor: own.blockEdge, backgroundColor: bar.isToCome ? own.toCome : own.block }
          : styles.barElsewhere,
        before && styles.goesOnBefore,
        after && styles.goesOnAfter,
      ]}
    >
      <Words
        kind="overDays"
        tone={!own || bar.isToCome || bar.isDone ? "label" : bar.name ? "ink" : "faint"}
        numberOfLines={1}
        style={[styles.unbroken, bar.isDone && styles.done]}
      >
        {bar.name || "No name"}
      </Words>
    </View>
  );
}

function TodayCircle() {
  const { colours, grow, lines } = useDesign();
  const styles = useStyles();
  return (
    <View style={styles.circle}>
      <Drawing width={grow(40)} height={grow(36)} box={[40, 36]}>
        <path
          d="M31 6 C22 1.5 7 4 4.5 15 C2.5 26 13 33.5 23 32 C34 30.5 38.5 20 34 11.5 C31.5 6.5 25 3.8 18 5"
          stroke={colours.red}
          strokeWidth={lines.mark}
        />
      </Drawing>
    </View>
  );
}

const aboveWeekdays = 14;
const weekdaysTall = 22;
const underMonth = 12;
const shortestWeek = 80;
const barsFrom = 29;
const aboveNames = 31;
const laneTall = 18;
const nameTall = 17;
const countTall = 16;

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
  month: {
    marginTop: -grow(aboveWeekdays),
    marginHorizontal: spacing.close,
    marginBottom: grow(underMonth) - spacing.pageEnd,
  },
  weekdays: { flexDirection: "row", height: grow(weekdaysTall) },
  weekday: { flex: 1, textAlign: "center" },
  week: { flexDirection: "row" },
  day: { flex: 1, minWidth: 0, borderTopWidth: lines.hair, borderTopColor: colours.rule },
  outside: { opacity: 0.42 },
  number: { height: grow(28), alignItems: "center", justifyContent: "center" },
  circle: { position: "absolute", left: "50%", top: grow(-4), marginLeft: grow(-20) },
  name: {
    height: grow(15),
    marginHorizontal: spacing.names,
    marginBottom: spacing.names,
    paddingLeft: grow(3),
    borderLeftWidth: lines.nameEdge,
    borderLeftColor: "transparent",
  },
  alone: { borderRadius: grow(3) },
  timedElsewhere: { borderStyle: "dashed", borderLeftColor: colours.dashes },
  aloneElsewhere: hatched({ colours, grow, lines, radii }),
  toCome: { opacity: 0.6 },
  done: { textDecorationLine: "line-through" },
  unbroken: { textOverflow: "clip" } as object,
  more: { paddingHorizontal: grow(7) },
  count: {
    flexDirection: "row",
    alignItems: "center",
    gap: grow(4),
    height: grow(countTall),
    paddingHorizontal: spacing.close,
  },
  ring: {
    width: grow(10),
    height: grow(10),
    borderRadius: grow(5),
    borderWidth: lines.count,
    borderColor: colours.label,
  },
  bars: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, pointerEvents: "none" },
  bar: {
    position: "absolute",
    height: grow(16),
    paddingHorizontal: grow(4),
    borderWidth: lines.hair,
    borderRadius: grow(7),
  },
  barElsewhere: onlyShown({ colours, grow, lines, radii }),
  goesOnBefore: { borderLeftWidth: 0, borderTopLeftRadius: 0, borderBottomLeftRadius: 0 },
  goesOnAfter: { borderRightWidth: 0, borderTopRightRadius: 0, borderBottomRightRadius: 0 },
}));
