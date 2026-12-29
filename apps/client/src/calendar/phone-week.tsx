import {
  memo,
  type ReactNode,
  use,
  useCallback,
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type HostInstance,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import type { Track } from "../design/moved-look";
import { elementOf, MovedView, scrollerOf } from "../design/moved-view";
import { ScrollView } from "../design/scroll-view";
import { SettlingPlaces } from "../design/settling-places";
import type { Stepping } from "../design/use-steps";
import { clipped, inertWhen, scrollsDown } from "../design/views";
import { RoomForCover } from "../frame/paper-page";
import { PagePartsContext } from "../frame/parts";
import { RowsInSight } from "../frame/rows-in-sight";
import { useClock } from "../household/clock";
import { useViewInSight } from "../household/view-in-sight";
import { CaretInSight } from "../writing/caret-in-sight";
import type { Paper } from "../writing/paper";
import type { Carrying } from "./carrying";
import { type DaysFacts, daysFacts } from "./day-facts";
import { type DaysLie, daysAround, daysLie, wordsStayIn } from "./days-lie";
import { barTall, besideDays, dayWide, headingTall, lanesTall, topOfLane } from "./heading-room";
import { HourLabels, HourLines, HoursOfDay, hoursInDay } from "./hours-of-days";
import { fromEnds, type Long, LongBar } from "./long-bar";
import { useLongs } from "./long-lanes";
import type { Lane } from "./month-layout";
import { type ScrolledHours, usePartsIn } from "./week";
import { Heading, ShowBefore, useDayWords } from "./week-headings";
import { dayAt, fewDays, placeOfDay } from "./week-layout";

type OnDays = {
  paper: Paper;
  carrying: Carrying;
  openEvent: string | null;
  onOpenEvent: (place: string) => void;
};

type Lying = {
  roomAboveHours: number;
  hoursDown: number;
  barDown: (place: string) => number;
  underBarsDown: (day: string) => number;
};

/** The days of a phone's week, three of them in sight, with what each has above its hours and what's
 *  at them. They lie in one row that a finger moves, and go on by as many days as it's let go at. */
export const PhoneWeek = memo(function PhoneWeek({
  first,
  stepping: { steps, shows },
  showsBefore,
  onShowBefore,
  scrolled,
  ...rest
}: OnDays & {
  /** The first day in sight. */
  first: string;
  stepping: Stepping;
  /** Whether it shows every hour, and what asks for that. */
  showsBefore: boolean;
  onShowBefore: () => void;
  scrolled: ScrolledHours;
}) {
  const { paper } = rest;
  const clock = useClock();
  const design = useDesign();
  const styles = useStyles();
  const { sizes, spacing, lines } = design;
  const hourTall = sizes.hour;
  const wide = dayWide(design, useWindowDimensions().width, fewDays);
  const at = placeOfDay(first);
  const [origin] = useState(at);
  const acrossOf = (place: number) => (place - origin) * wide;
  const days = useDaysAround(at);
  const facts = useViewInSight(
    useCallback(({ asPlanned }) => daysFacts(asPlanned, clock, days), [clock, days]),
  );
  const longs = useLongs(facts.lasting);
  const { names, toDo } = useDayWords(facts.days, fewDays);
  const lieAt = useMemo(() => {
    const known = new Map<number, DaysLie<Long>>();
    const from = placeOfDay(facts.days[0]?.day ?? "");
    const tallOf = ({ names: named, toDo: tasks }: DaysFacts["days"][number], lanes: number) =>
      headingTall(design, {
        isAbove: names.isAbove,
        lanes,
        names: named.length,
        hasToDo: tasks > 0,
      });
    return (place: number) => {
      const lie =
        known.get(place) ?? daysLie({ days: facts.days, lasting: longs }, place - from, tallOf);
      known.set(place, lie);
      return lie;
    };
  }, [facts, longs, names, design]);
  const now = lieAt(at);

  const [stays, setStays] = useState({ at, hour: hourScrolledTo(scrolled) });
  if (stays.at !== at) setStays({ at, hour: hourScrolledTo(scrolled) });
  const firstHour = showsBefore ? 0 : Math.min(now.firstHour, stays.hour);

  const [places] = useState(() => new SettlingPlaces<Lying>(steps));
  const scroller = useRef<HTMLElement | null>(null);
  const taller = useRef(0);
  const parts = use(PagePartsContext);
  const partsHere = usePartsIn(scroller);
  useLayoutEffect(() => {
    const ofPage = parts.scroll;
    parts.scroll = scroller.current;
    return () => {
      parts.scroll = ofPage;
    };
  }, [parts]);
  useLayoutEffect(() => places.follow(), [places]);
  useLayoutEffect(() => {
    const scroll = scroller.current;
    if (!scroll) return;
    const { at: hour } = scrolled;
    taller.current = 0;
    scroll.style.marginBottom = "";
    scroll.scrollTop = hour === null ? 0 : (hour - firstHour) * hourTall;
  }, [scrolled, firstHour, hourTall]);
  useLayoutEffect(() => {
    const lyingAt = (place: number): Lying => {
      const lie = lieAt(place);
      const { bars, lanes, tall } = lie;
      const down = scroller.current?.scrollTop ?? 0;
      let hoursDown = -firstHour * hourTall - down;
      if (place !== at && scroller.current) {
        const { scrollHeight, clientHeight } = scroller.current;
        const next = showsBefore ? 0 : Math.min(lie.firstHour, hourScrolledTo(scrolled));
        const wants = scrolled.at === null ? 0 : (scrolled.at - next) * hourTall;
        const most = scrollHeight - clientHeight + taller.current;
        const mostThere = most + (firstHour - next) * hourTall + tall - now.tall;
        hoursDown = -next * hourTall - Math.max(0, Math.min(mostThere, wants));
      }
      return {
        roomAboveHours: tall,
        hoursDown,
        barDown: (of) => {
          const { lane = 0 } = bars.find(({ date }) => date.place === of) ?? {};
          return topOfLane(design, lane, names.isAbove);
        },
        underBarsDown: (day) => lanesTall(design, lanes[days.indexOf(day)] ?? 0),
      };
    };
    places.drawn(at, lyingAt);
  }, [places, at, lieAt, now, days, names, design, firstHour, hourTall, showsBefore, scrolled]);

  const scroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { y } = nativeEvent.contentOffset;
    scrolled.at = y <= 0 ? null : y / hourTall + firstHour;
  };
  const goesDown = useCallback(
    (view: HostInstance | null) => {
      if (!view) return;
      return places.add(
        elementOf(view),
        ({ roomAboveHours }) => roomAboveHours,
        (path) => {
          const { current } = scroller;
          if (!current) return;
          const left = current.scrollHeight - current.clientHeight + taller.current;
          const up = path ? Math.max(0, -Math.min(...path.is)) : 0;
          taller.current = Math.min(up, Math.max(0, left - current.scrollTop));
          current.style.marginBottom = taller.current > 0 ? `${-taller.current}px` : "";
        },
      );
    },
    [places],
  );
  const edge = usePlaced(places, ({ roomAboveHours }) => roomAboveHours);
  const unmoved = usePlaced(places, ({ roomAboveHours }) => -roomAboveHours);
  const labels = usePlaced(places, ({ hoursDown }) => hoursDown);
  const hours = usePlaced(places, ({ hoursDown }) => hoursDown);
  const within = useRef<HTMLElement | null>(null);
  const headingsWithin = useRef<HTMLElement | null>(null);
  const look = useMemo(
    () => ({
      translateX: {
        at: [origin - farthest, origin + farthest],
        is: [farthest * wide, -farthest * wide],
      },
    }),
    [origin, wide],
  );
  const isInSight = (from: number, to = from) => from < at + fewDays && to >= at;
  const all = hoursInDay * hourTall;
  const top = -firstHour * hourTall;
  return (
    <View ref={shows} style={[styles.week, clipped]}>
      <View style={{ height: now.tall + spacing.close + lines.hair }}>
        <View ref={edge} style={styles.edge}>
          <View style={styles.beside}>
            {firstHour > 0 ? <ShowBefore onPress={onShowBefore} /> : null}
          </View>
          <View
            ref={(view) => {
              headingsWithin.current = view && elementOf(view);
            }}
            style={[styles.headings, clipped]}
          >
            <View ref={unmoved} style={styles.unmoved}>
              <MovedView motion={steps.motion} look={look} style={styles.row}>
                {facts.days.map((day, index) => {
                  const place = placeOfDay(day.day);
                  return (
                    <HeadingInRow
                      key={day.day}
                      isInSight={isInSight(place)}
                      style={{ left: acrossOf(place), width: wide, minHeight: now.tall }}
                      facts={day}
                      names={names}
                      toDo={toDo[index] ?? ""}
                      lanes={now.lanes[index] ?? 0}
                      within={headingsWithin}
                      places={places}
                      {...rest}
                    />
                  );
                })}
                {now.bars.map(({ date, from, to, ...lane }) => {
                  const [starts, ends] = [from, to].map((index) => placeOfDay(days[index] ?? ""));
                  if (starts === undefined || ends === undefined) return null;
                  return (
                    <BarInRow
                      key={date.place}
                      isInSight={isInSight(starts, ends)}
                      showsStart={starts >= at && !lane.goesOn.before}
                      left={acrossOf(starts)}
                      top={topOfLane(design, lane.lane, names.isAbove)}
                      starts={starts}
                      days={ends - starts + 1}
                      dayWide={wide}
                      long={date}
                      lane={lane}
                      steps={steps}
                      places={places}
                      {...rest}
                    />
                  );
                })}
              </MovedView>
            </View>
          </View>
        </View>
      </View>
      <View ref={goesDown} style={styles.week}>
        <ScrollView
          ref={(view: ScrollViewInstance | null) => {
            scroller.current = scrollerOf(view);
          }}
          onScroll={scroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          style={[styles.scroll, scrollsDown]}
          contentContainerStyle={styles.scrolled}
        >
          <View style={[styles.hours, { height: all + top }]}>
            <View style={[styles.labels, clipped]}>
              <View ref={labels} style={{ top }}>
                <HourLabels firstHour={0} />
              </View>
            </View>
            <View
              ref={(view) => {
                within.current = view && elementOf(view);
              }}
              style={[styles.days, clipped]}
            >
              <View ref={hours} style={[styles.allHours, { top, height: all }]}>
                <HourLines firstHour={0} />
                <MovedView motion={steps.motion} look={look} style={StyleSheet.absoluteFill}>
                  {facts.days.map((day) => {
                    const place = placeOfDay(day.day);
                    return (
                      <InRow
                        key={day.day}
                        isInSight={isInSight(place)}
                        style={{ left: acrossOf(place), width: wide, height: all }}
                      >
                        <HoursOfDay
                          facts={day}
                          firstHour={0}
                          isTight
                          hasShade
                          scroller={scroller}
                          within={within}
                          {...rest}
                        />
                      </InRow>
                    );
                  })}
                </MovedView>
              </View>
            </View>
          </View>
          <RoomForCover />
        </ScrollView>
      </View>
      <CaretInSight paper={paper} parts={partsHere} />
    </View>
  );
});

function HeadingInRow({
  isInSight,
  style,
  places,
  ...heading
}: OnDays & {
  isInSight: boolean;
  style: ViewStyle;
  facts: DaysFacts["days"][number];
  names: ReturnType<typeof useDayWords>["names"];
  toDo: string;
  lanes: number;
  within: { readonly current: HTMLElement | null };
  places: SettlingPlaces<Lying>;
}) {
  const { paper: _, ...rest } = heading;
  const { day } = heading.facts;
  const underBars = usePlaced(
    places,
    useCallback((lying: Lying) => lying.underBarsDown(day), [day]),
  );
  return (
    <InRow isInSight={isInSight} style={style}>
      <Heading {...rest} isShown underBars={underBars} />
    </InRow>
  );
}

function BarInRow({
  isInSight,
  showsStart,
  left,
  top,
  starts,
  days,
  dayWide,
  long,
  lane,
  steps,
  places,
  ...rest
}: OnDays & {
  isInSight: boolean;
  showsStart: boolean;
  left: number;
  top: number;
  starts: number;
  days: number;
  dayWide: number;
  long: Long;
  lane: Pick<Lane, "lane" | "goesOn">;
  steps: Stepping["steps"];
  places: SettlingPlaces<Lying>;
}) {
  const { grow } = useDesign();
  const { place } = long;
  const lies = usePlaced(
    places,
    useCallback((lying: Lying) => lying.barDown(place), [place]),
  );
  const { before, after } = lane.goesOn;
  const [fromStart, fromEnd] = [before ? 0 : grow(fromEnds), after ? 0 : grow(fromEnds)];
  const width = days * dayWide;
  const least = grow(leastOfName);
  const words = useCallback(
    (view: HostInstance | null) => {
      if (!view) return;
      const bar = { from: starts, left: fromStart, width: width - fromStart - fromEnd };
      const translateX: Track = wordsStayIn(bar, dayWide, least);
      return steps.motion.bind(elementOf(view), { translateX });
    },
    [steps, starts, fromStart, fromEnd, width, dayWide, least],
  );
  const height = grow(barTall);
  return (
    <InRow ref={lies} isInSight={isInSight} style={{ left, top, width, height }}>
      <LongBar
        long={long}
        lane={{ ...lane, from: 0, to: 0 }}
        count={1}
        top={0}
        height={height}
        showsStart={showsStart}
        words={words}
        {...rest}
      />
    </InRow>
  );
}

function InRow({
  isInSight,
  style,
  children,
  ref,
}: {
  isInSight: boolean;
  style: ViewStyle;
  children: ReactNode;
  ref?: (view: HostInstance | null) => (() => void) | undefined;
}) {
  const ofPage = use(PagePartsContext);
  const styles = useStyles();
  const [rows] = useState(() => new RowsInSight());
  const own = useMemo(() => ({ ...ofPage, rows }), [ofPage, rows]);
  useLayoutEffect(
    () => (isInSight ? rows.showOn(ofPage.rows) : undefined),
    [isInSight, rows, ofPage],
  );
  return (
    <View
      ref={ref ?? null}
      {...inertWhen(!isInSight)}
      aria-hidden={!isInSight}
      style={[styles.inRow, style]}
    >
      <PagePartsContext value={own}>{children}</PagePartsContext>
    </View>
  );
}

function useDaysAround(at: number): readonly string[] {
  const [from, to] = daysAround(at, useDeferredValue<number | null>(at, null));
  return useMemo(
    () => Array.from({ length: to - from }, (_, index) => dayAt(from + index)),
    [from, to],
  );
}

function usePlaced(places: SettlingPlaces<Lying>, lies: (lying: Lying) => number) {
  const kept = useRef(lies);
  kept.current = lies;
  return useCallback(
    (view: HostInstance | null) =>
      view ? places.add(elementOf(view), (lying) => kept.current(lying)) : undefined,
    [places],
  );
}

function hourScrolledTo({ at }: ScrolledHours): number {
  return at === null ? hoursInDay : Math.floor(at);
}

const farthest = 1_000_000;
const leastOfName = 40;
const above = 1000;

const useStyles = stylesFrom(({ colours, edges, grow, lines, spacing }) => {
  const besideHours = spacing.close + grow(besideDays);
  const beforeHour = grow(6);
  return {
    week: { flex: 1, minHeight: 0 },
    edge: {
      ...StyleSheet.absoluteFill,
      borderBottomWidth: lines.hair,
      borderBottomColor: colours.rule,
      userSelect: "none",
      pointerEvents: "box-none",
    },
    beside: { position: "absolute", left: spacing.close, bottom: spacing.close },
    headings: {
      position: "absolute",
      left: besideHours,
      right: spacing.edge,
      top: -above,
      bottom: 0,
      pointerEvents: "box-none",
    },
    unmoved: { position: "absolute", left: 0, right: 0, top: above, bottom: 0 },
    row: { ...StyleSheet.absoluteFill, pointerEvents: "box-none" },
    inRow: { position: "absolute", top: 0, flexDirection: "row" },
    scroll: { flex: 1 },
    scrolled: { paddingBottom: edges.bottom + spacing.pageEnd },
    hours: {
      flexDirection: "row",
      marginTop: spacing.row,
      paddingLeft: spacing.close,
      paddingRight: spacing.edge,
    },
    labels: { width: grow(besideDays), marginTop: -beforeHour, paddingTop: beforeHour },
    days: { flex: 1, minWidth: 0 },
    allHours: { position: "absolute", left: 0, right: 0 },
  };
});
