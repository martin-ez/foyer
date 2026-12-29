import { memo } from "react";
import { View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Hatching, hatched } from "../design/only-shown";
import { Words } from "../design/words";
import { OnSpot } from "../frame/drop-spots";
import { useClock } from "../household/clock";
import { weekdayOf } from "../household/date-words";
import { isSame, useView } from "../household/household-context";
import type { Carrying } from "./carrying";
import { type DaysFacts, daysOfMonthFacts } from "./day-facts";
import { OpensDay, useDayPlace } from "./day-parts";
import type { Long } from "./long-bar";
import { useLongLanes } from "./long-lanes";
import { type Lane, weeksOf } from "./month-layout";
import { TodayCircle } from "./today-circle";

/** A month beside something on a narrow window, with only a few dots under each day that has
 *  something, and a pale band behind the days that something lasts. */
export const SmallMonth = memo(function SmallMonth({
  month,
  ...rest
}: {
  month: string;
  isShown: boolean;
  carrying: Carrying;
}) {
  const clock = useClock();
  const styles = useStyles();
  const weeks = weeksOf(month);
  const { days, lasting } = useView(({ asPlanned }) =>
    daysOfMonthFacts(asPlanned, clock, weeks.flat()),
  );
  return (
    <View style={styles.month}>
      <View aria-hidden style={styles.week}>
        {(weeks[0] ?? []).map((day) => (
          <Words key={day} kind="fieldName" style={styles.weekday}>
            {weekdayOf(day).charAt(0)}
          </Words>
        ))}
      </View>
      {weeks.map((week, index) => (
        <Week
          key={week[0]}
          month={month}
          days={days.slice(index * 7, index * 7 + 7)}
          lasting={lasting}
          {...rest}
        />
      ))}
    </View>
  );
});

type OfWeek = { month: string; isShown: boolean; carrying: Carrying };

const Week = memo(function Week({ days, lasting, ...rest }: OfWeek & DaysFacts) {
  const styles = useStyles();
  const lanes = useLongLanes(
    days.map(({ day }) => day),
    lasting,
  );
  const count = Math.max(1, ...lanes.map(({ lane }) => lane + 1));
  return (
    <View style={styles.week}>
      <View aria-hidden style={styles.bands}>
        {lanes.map(({ date, ...lane }) => (
          <Band key={date.place} long={date} lane={lane} count={count} />
        ))}
      </View>
      {days.map((day) => (
        <Day key={day.day} facts={day} {...rest} />
      ))}
    </View>
  );
}, isSame);

function Band({ long, lane, count }: { long: Long; lane: Lane; count: number }) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const { before, after } = lane.goesOn;
  const tall = bandsTall / count;
  const own = "hue" in long ? colours.hues[long.hue] : null;
  const isToCome = "isToCome" in long && long.isToCome;
  const [atStart, atEnd] = [before ? 0 : grow(13), after ? 0 : grow(13)];
  return (
    <View
      style={[
        own ? { backgroundColor: isToCome ? own.panel : own.clicked } : styles.elsewhere,
        {
          position: "absolute",
          left: `${(lane.from / 7) * 100}%`,
          right: `${((6 - lane.to) / 7) * 100}%`,
          top: grow(2 + lane.lane * tall),
          height: grow(tall),
          borderTopLeftRadius: atStart,
          borderBottomLeftRadius: atStart,
          borderTopRightRadius: atEnd,
          borderBottomRightRadius: atEnd,
        },
      ]}
    >
      {own ? null : <Hatching />}
    </View>
  );
}

const Day = memo(function Day({
  facts: { day, names, hours, toDo },
  month,
  isShown,
  carrying,
}: OfWeek & { facts: DaysFacts["days"][number] }) {
  const { today } = useClock();
  const { colours } = useDesign();
  const styles = useStyles();
  const { view, isOpened, isHot } = useDayPlace(day, "month", isShown, { room: "none" });
  const all = [...names, ...hours];
  const dots = [
    ...all.map((thing) => ("calendar" in thing ? null : thing.hue)),
    ...(toDo > 0 ? ["tasks" as const] : []),
  ].slice(0, mostDots);
  return (
    <View ref={view} style={[styles.day, day.slice(0, 7) !== month.slice(0, 7) && styles.outside]}>
      <OpensDay
        day={day}
        isToday={day === today}
        events={all.length}
        toDo={toDo}
        carrying={carrying}
      />
      <OnSpot isOver={isHot}>
        <View style={[styles.number, isOpened && styles.opened, isHot && styles.hot]}>
          <Words kind="smallDay" tone={day < today ? "past" : "ink"}>
            {Number(day.slice(8))}
          </Words>
          {day === today ? <TodayCircle top={-1} /> : null}
        </View>
      </OnSpot>
      <View style={styles.dots}>
        {dots.map((dot, index) => (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: dots are only told apart by where they are.
            key={index}
            style={[
              styles.dot,
              dot === null
                ? styles.slash
                : dot === "tasks"
                  ? styles.tasks
                  : { backgroundColor: colours.hues[dot].own },
            ]}
          />
        ))}
      </View>
    </View>
  );
}, isSame);

const mostDots = 3;
const bandsTall = 30;

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
  month: { marginHorizontal: spacing.mark, rowGap: spacing.close, userSelect: "none" },
  week: { flexDirection: "row" },
  weekday: { flex: 1, textAlign: "center", lineHeight: grow(18) },
  bands: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, pointerEvents: "none" },
  elsewhere: hatched({ colours, grow, lines, radii }),
  day: { flex: 1, minWidth: 0, height: grow(50), alignItems: "center" },
  outside: { opacity: 0.42 },
  number: {
    width: grow(34),
    height: grow(34),
    alignItems: "center",
    borderRadius: grow(17),
    pointerEvents: "none",
  },
  opened: { backgroundColor: colours.selected },
  hot: { backgroundColor: colours.ink },
  dots: { flexDirection: "row", gap: grow(3), marginTop: grow(3), pointerEvents: "none" },
  dot: { width: grow(5), height: grow(5), borderRadius: grow(3) },
  tasks: { borderWidth: lines.hair, borderColor: colours.label },
  slash: {
    width: lines.now,
    borderRadius: 0,
    backgroundColor: colours.dashes,
    transform: [{ rotate: "45deg" }],
  },
}));
