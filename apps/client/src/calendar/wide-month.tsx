import { memo } from "react";
import { View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { clipped } from "../design/views";
import { Words } from "../design/words";
import { useColumn } from "../frame/column";
import { OnSpot } from "../frame/drop-spots";
import { useClock } from "../household/clock";
import { weekdayOf } from "../household/date-words";
import { isSame, useView } from "../household/household-context";
import type { Paper } from "../writing/paper";
import type { Carrying } from "./carrying";
import { type DaysFacts, daysOfMonthFacts } from "./day-facts";
import { EventInDay, OpensDay, OwnInDay, useDayPlace } from "./day-parts";
import { LongBar } from "./long-bar";
import { useLongLanes } from "./long-lanes";
import { lanesOver, namesThatFit, weeksOf } from "./month-layout";
import { TodayCircle } from "./today-circle";

type MonthProps = {
  month: string;
  paper: Paper;
  isShown: boolean;
  carrying: Carrying;
  openEvent: string | null;
  onOpenEvent: (place: string) => void;
};

type OfWeek = Omit<MonthProps, "month"> & {
  /** How tall it is. */
  tall: number;
  /** Large text leaves no room for names, which are counted instead. */
  showsNames: boolean;
};

const largeText = 1.2;

/** A month that fills its column, with what each day has by its name, and what lasts several days as
 *  bars across them. */
export const WideMonth = memo(function WideMonth({ month, ...rest }: MonthProps) {
  const clock = useClock();
  const { grow, scale } = useDesign();
  const { height = 0 } = useColumn() ?? {};
  const styles = useStyles();
  const weeks = weeksOf(month);
  const facts = useView(({ asPlanned }) => daysOfMonthFacts(asPlanned, clock, weeks.flat()));
  const tall = Math.max(
    grow(shortestWeek),
    Math.floor((height - grow(aroundWeeks)) / weeks.length),
  );
  return (
    <View style={styles.month}>
      <View aria-hidden style={styles.weekdays}>
        {(weeks[0] ?? []).map((day) => (
          <Words key={day} kind="inWeek" style={styles.weekday}>
            {weekdayOf(day)}
          </Words>
        ))}
      </View>
      {weeks.map((days, index) => (
        <Week
          key={days[0]}
          month={month}
          days={facts.days.slice(index * 7, index * 7 + 7)}
          lasting={facts.lasting}
          tall={tall}
          showsNames={scale < largeText}
          {...rest}
        />
      ))}
    </View>
  );
});

const Week = memo(function Week({
  month,
  days,
  lasting,
  ...rest
}: OfWeek & DaysFacts & { month: string }) {
  const { grow } = useDesign();
  const styles = useStyles();
  const lanes = useLongLanes(
    days.map(({ day }) => day),
    lasting,
  );
  const { tall, paper, carrying, openEvent, onOpenEvent } = rest;
  return (
    <View style={[styles.week, { height: tall }]}>
      {days.map((day, index) => (
        <Day
          key={day.day}
          facts={day}
          isInMonth={day.day.slice(0, 7) === month.slice(0, 7)}
          lanes={lanesOver(index, lanes)}
          {...rest}
        />
      ))}
      <View style={[styles.bars, clipped]}>
        {lanes.map(({ date, ...lane }) => (
          <LongBar
            key={date.place}
            long={date}
            paper={paper}
            lane={lane}
            count={days.length}
            top={grow(aboveBars + lane.lane * laneTall)}
            height={grow(barTall)}
            carrying={carrying}
            openEvent={openEvent}
            onOpenEvent={onOpenEvent}
          />
        ))}
      </View>
    </View>
  );
}, isSame);

const Day = memo(function Day({
  facts: { day, names, hours, toDo },
  isInMonth,
  lanes,
  tall,
  showsNames,
  isShown,
  carrying,
  openEvent,
  onOpenEvent,
}: Omit<OfWeek, "paper"> & {
  facts: DaysFacts["days"][number];
  isInMonth: boolean;
  lanes: number;
}) {
  const { today } = useClock();
  const { grow } = useDesign();
  const styles = useStyles();
  const all = [...names, ...hours];
  const room = Math.floor((tall - grow(aboveBars + lanes * laneTall)) / grow(nameTall));
  const roomForMore = showsNames && all.length < room ? "any" : "lasting";
  const { view, isOpened, isHot } = useDayPlace(day, "month", isShown, { room: roomForMore });
  const shown = showsNames ? namesThatFit(all.length, room) : 0;
  const more = all.length - shown;
  return (
    <View ref={view} style={[styles.day, clipped, !isInMonth && styles.outside]}>
      <View style={[styles.lit, isOpened && styles.opened, isHot && styles.hot]} />
      <OpensDay
        day={day}
        isToday={day === today}
        events={all.length}
        toDo={toDo}
        carrying={carrying}
      />
      <OnSpot isOver={isHot}>
        <View style={styles.top}>
          <View>
            <Words kind="monthDay" tone={day < today ? "past" : "ink"}>
              {Number(day.slice(8))}
            </Words>
            {day === today ? <TodayCircle top={-5} /> : null}
          </View>
          {toDo > 0 ? (
            <Words kind="inWeek" numberOfLines={1}>
              {showsNames ? `${toDo} to do` : toDo}
            </Words>
          ) : null}
        </View>
        <View style={{ height: grow(lanes * laneTall) }} />
        <View style={styles.names}>
          {all
            .slice(0, shown)
            .map((thing) =>
              "calendar" in thing ? (
                <EventInDay
                  key={thing.place}
                  event={thing}
                  isOpen={thing.place === openEvent}
                  onOpen={onOpenEvent}
                />
              ) : (
                <OwnInDay
                  key={thing.place}
                  thing={thing}
                  isTimed={"at" in thing}
                  carrying={carrying}
                />
              ),
            )}
          {more > 0 ? (
            <Words kind="fieldName" numberOfLines={1} style={styles.more}>
              {`+${more}${shown > 0 ? " more" : ""}`}
            </Words>
          ) : null}
        </View>
      </OnSpot>
    </View>
  );
}, isSame);

const aboveBars = 33;
const laneTall = 23;
const barTall = 20;
const nameTall = 19;
const shortestWeek = 60;
const aroundWeeks = 88 + 24 + 14;

const useStyles = stylesFrom(({ colours, grow, lines, spacing }) => ({
  month: {
    userSelect: "none",
    flex: 1,
    minHeight: 0,
    paddingLeft: spacing.page,
    paddingRight: spacing.heading,
    paddingBottom: spacing.edge,
  },
  weekdays: { flexDirection: "row", height: grow(24) },
  weekday: { flex: 1, paddingHorizontal: grow(8) },
  week: { flexDirection: "row" },
  day: { flex: 1, minWidth: 0, borderTopWidth: lines.hair, borderTopColor: colours.rule },
  outside: { opacity: 0.42 },
  lit: {
    position: "absolute",
    left: 2,
    right: 2,
    top: 2,
    bottom: 2,
    borderRadius: grow(10),
    pointerEvents: "none",
  },
  opened: { backgroundColor: colours.selected },
  hot: { backgroundColor: colours.ink },
  top: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingTop: spacing.close,
    paddingHorizontal: grow(8),
    pointerEvents: "none",
  },
  names: {
    paddingLeft: spacing.close,
    paddingRight: grow(4),
    pointerEvents: "box-none",
  },
  more: { pointerEvents: "none" },
  bars: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, pointerEvents: "box-none" },
}));
