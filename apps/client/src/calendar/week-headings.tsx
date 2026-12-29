import { memo, type Ref, useMemo } from "react";
import { type HostInstance, useWindowDimensions, View } from "react-native";
import { PictureButton } from "../design/button";
import { stylesFrom, useDesign } from "../design/design";
import { Picture } from "../design/picture";
import { clipped } from "../design/views";
import { Words } from "../design/words";
import { useColumn } from "../frame/column";
import { OnSpot } from "../frame/drop-spots";
import { useClock } from "../household/clock";
import { weekdayOf } from "../household/date-words";
import { isSame } from "../household/household-context";
import type { Paper } from "../writing/paper";
import type { Carrying } from "./carrying";
import type { DaysFacts } from "./day-facts";
import type { Within } from "./day-grounds";
import { type DayNames, dayNamesIn, numberOf, toDoIn } from "./day-names";
import { EventInDay, OpensDay, OwnInDay, useDayPlace } from "./day-parts";
import {
  afterDay,
  barTall,
  beforeDay,
  besideDays,
  besideNumber,
  dayWide,
  lanesTall,
  shortestHeading,
  topOfLane,
} from "./heading-room";
import { LongBar } from "./long-bar";
import { useLongLanes } from "./long-lanes";
import { lanesOver } from "./month-layout";
import { TodayCircle } from "./today-circle";

type HeadingProps = {
  isShown: boolean;
  carrying: Carrying;
  openEvent: string | null;
  onOpenEvent: (place: string) => void;
};

/** What's above the hours of a week: the days, how many tasks each has, what has no hour there, and
 *  what lasts several days, as bars across them. */
export const WeekHeadings = memo(function WeekHeadings({
  paper,
  facts: { days, lasting },
  onShowBefore,
  ...rest
}: HeadingProps & {
  paper: Paper;
  facts: DaysFacts;
  /** Shows the hours before the first one, or null when they show already. */
  onShowBefore: (() => void) | null;
}) {
  const design = useDesign();
  const styles = useStyles();
  const lanes = useLongLanes(
    days.map(({ day }) => day),
    lasting,
  );
  const { names, toDo } = useDayWords(days);
  return (
    <View style={styles.headings}>
      <View style={styles.beside}>
        {onShowBefore ? <ShowBefore onPress={onShowBefore} /> : null}
      </View>
      {days.map((day, index) => (
        <Heading
          key={day.day}
          facts={day}
          names={names}
          toDo={toDo[index] ?? ""}
          lanes={lanesOver(index, lanes)}
          {...rest}
        />
      ))}
      <View style={styles.bars}>
        {lanes.map(({ date, ...lane }) => (
          <LongBar
            key={date.place}
            long={date}
            paper={paper}
            lane={lane}
            count={days.length}
            top={topOfLane(design, lane.lane, names.isAbove)}
            height={design.grow(barTall)}
            {...rest}
          />
        ))}
      </View>
    </View>
  );
}, isSame);

/** What each of `days` says of which one it is and how much there is to do, with room for `inSight`
 *  of them side by side. */
export function useDayWords(
  days: DaysFacts["days"],
  inSight = days.length,
): { names: DayNames; toDo: string[] } {
  const { width: window } = useWindowDimensions();
  const width = useColumn()?.width ?? window;
  const design = useDesign();
  return useMemo(() => {
    const { grow, text } = design;
    const room = dayWide(design, width, inSight) - grow(beforeDay + afterDay);
    const counts = days.map(({ toDo }) => toDo);
    return {
      names: dayNamesIn(days[0]?.day ?? "", room, grow(besideNumber), text),
      toDo: toDoIn(counts, room, text),
    };
  }, [days, inSight, width, design]);
}

/** Opens the hours of a day before the first one that shows. */
export function ShowBefore({ onPress }: { onPress: () => void }) {
  const styles = useStyles();
  return (
    <PictureButton label="Show the hours before" onPress={onPress} style={styles.before}>
      <Picture icon="before" size={18} line="strong" tone="label" />
    </PictureButton>
  );
}

/** A day above its hours: which one it is, how much there is to do, and what has no hour there. */
export const Heading = memo(function Heading({
  facts: { day, names, hours, toDo: tasks },
  names: { letters, isAbove },
  toDo,
  lanes,
  isShown,
  carrying,
  openEvent,
  onOpenEvent,
  within,
  underBars,
}: HeadingProps & {
  facts: DaysFacts["days"][number];
  names: DayNames;
  toDo: string;
  /** How many lanes of bars are over it. */
  lanes: number;
  within?: Within;
  /** The `ref` of what's under those bars. */
  underBars?: Ref<HostInstance>;
}) {
  const { today } = useClock();
  const design = useDesign();
  const styles = useStyles();
  const { view, isOpened, isHot } = useDayPlace(day, "heading", isShown, { within });
  return (
    <View
      ref={view}
      style={[styles.heading, clipped, isOpened && styles.opened, isHot && styles.hot]}
    >
      <OpensDay
        day={day}
        isToday={day === today}
        events={names.length + hours.length}
        toDo={tasks}
        carrying={carrying}
      />
      <OnSpot isOver={isHot}>
        <View style={[styles.day, isAbove && styles.underName]}>
          <View>
            <Words kind="weekDay" tone={day < today ? "past" : "ink"}>
              {numberOf(day)}
            </Words>
            {day === today ? <TodayCircle /> : null}
          </View>
          <Words kind="inWeek" aria-hidden numberOfLines={1}>
            {weekdayOf(day).slice(0, letters)}
          </Words>
        </View>
        <View style={{ height: lanesTall(design, lanes) }} />
        <View ref={underBars ?? null} style={styles.underBars}>
          {toDo ? (
            <Words kind="inWeek" aria-hidden numberOfLines={1} style={styles.toDo}>
              {toDo}
            </Words>
          ) : null}
          {names.map((name) =>
            "calendar" in name ? (
              <EventInDay
                key={name.place}
                event={name}
                isOpen={name.place === openEvent}
                onOpen={onOpenEvent}
              />
            ) : (
              <OwnInDay key={name.place} thing={name} carrying={carrying} />
            ),
          )}
        </View>
      </OnSpot>
    </View>
  );
}, isSame);

const useStyles = stylesFrom(({ colours, grow, lines, spacing }) => ({
  headings: {
    flexDirection: "row",
    paddingLeft: spacing.close,
    paddingRight: spacing.edge,
    paddingBottom: spacing.close,
    borderBottomWidth: lines.hair,
    borderBottomColor: colours.rule,
    userSelect: "none",
  },
  beside: { width: grow(besideDays), justifyContent: "flex-end" },
  before: { width: grow(40), minWidth: grow(40), height: grow(30) },
  heading: {
    flex: 1,
    minWidth: 0,
    minHeight: grow(shortestHeading),
    paddingTop: spacing.close,
    paddingBottom: spacing.close,
    paddingLeft: grow(beforeDay),
    paddingRight: grow(afterDay),
    borderRadius: grow(12),
  },
  opened: { backgroundColor: colours.selected },
  hot: { backgroundColor: colours.ink },
  day: {
    flexDirection: "row",
    alignItems: "baseline",
    alignSelf: "flex-start",
    gap: grow(besideNumber),
    pointerEvents: "none",
  },
  underName: { flexDirection: "column-reverse", alignItems: "flex-start", gap: 0 },
  underBars: { pointerEvents: "box-none" },
  toDo: { pointerEvents: "none" },
  bars: {
    position: "absolute",
    left: spacing.close + grow(besideDays),
    right: spacing.edge,
    top: 0,
    bottom: 0,
    pointerEvents: "box-none",
  },
}));
