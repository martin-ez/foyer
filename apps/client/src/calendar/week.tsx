import { addDays } from "@foyer/shared";
import { memo, use, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  View,
} from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { scrollerOf } from "../design/moved-view";
import { ScrollView } from "../design/scroll-view";
import { scrollsDown } from "../design/views";
import { useColumn } from "../frame/column";
import { RoomForCover } from "../frame/paper-page";
import { PagePartsContext } from "../frame/parts";
import { useClock } from "../household/clock";
import { useViewInSight } from "../household/view-in-sight";
import { CaretInSight } from "../writing/caret-in-sight";
import type { Paper } from "../writing/paper";
import type { Carrying } from "./carrying";
import { daysFacts } from "./day-facts";
import { HoursOfDays } from "./hours-of-days";
import { WeekHeadings } from "./week-headings";

/** Which hour is at the top of the weeks as they scroll, or null while they're at their first one,
 *  and what brings each of the weeks drawn there, so that turning keeps the hour. */
export type ScrolledHours = { at: number | null; readonly weeks: Set<() => void> };

/** What a week of the calendar takes. */
export type WeekProps = {
  /** The first day it shows, and how many. */
  first: string;
  count: number;
  paper: Paper;
  isShown: boolean;
  isTight: boolean;
  /** Whether it shows every hour, and what asks for that. */
  showsBefore: boolean;
  onShowBefore: () => void;
  carrying: Carrying;
  scrolled: ScrolledHours;
  openEvent: string | null;
  onOpenEvent: (place: string) => void;
};

/** A week of the calendar, or some of its days: what each day has above its hours, and what's at
 *  them, which scrolls under that. */
export const Week = memo(function Week({
  first,
  count,
  paper,
  isShown,
  isTight,
  showsBefore,
  onShowBefore,
  carrying,
  scrolled,
  openEvent,
  onOpenEvent,
}: WeekProps) {
  const clock = useClock();
  const { sizes } = useDesign();
  const parts = use(PagePartsContext);
  const styles = useStyles();
  const facts = useViewInSight(
    useCallback(
      ({ asPlanned }) =>
        daysFacts(
          asPlanned,
          clock,
          Array.from({ length: count }, (_, by) => addDays(first, by)),
        ),
      [clock, first, count],
    ),
  );
  const firstHour = showsBefore ? 0 : Math.min(...facts.days.map((day) => day.firstHour));
  const scroller = useRef<HTMLElement | null>(null);
  const hourTall = sizes.hour;
  useLayoutEffect(() => {
    const goThere = () => {
      if (!scroller.current) return;
      const { at } = scrolled;
      scroller.current.scrollTop = at === null ? 0 : (at - firstHour) * hourTall;
    };
    goThere();
    scrolled.weeks.add(goThere);
    return () => {
      scrolled.weeks.delete(goThere);
    };
  }, [scrolled, firstHour, hourTall]);
  const fillsScreen = useColumn() === null;
  useLayoutEffect(() => {
    if (!fillsScreen) return;
    const ofPage = parts.scroll;
    parts.scroll = scroller.current;
    return () => {
      parts.scroll = ofPage;
    };
  }, [parts, fillsScreen]);
  const scroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!isShown) return;
    const { y } = nativeEvent.contentOffset;
    scrolled.at = y <= 0 ? null : y / hourTall + firstHour;
    for (const goThere of scrolled.weeks) goThere();
  };
  const inSight = useMemo(
    () => ({
      ...parts,
      get scroll() {
        return scroller.current;
      },
    }),
    [parts],
  );
  return (
    <View style={styles.week}>
      <WeekHeadings
        paper={paper}
        facts={facts}
        isShown={isShown}
        onShowBefore={firstHour > 0 ? onShowBefore : null}
        carrying={carrying}
        openEvent={openEvent}
        onOpenEvent={onOpenEvent}
      />
      <ScrollView
        ref={(view: ScrollViewInstance | null) => {
          scroller.current = scrollerOf(view);
        }}
        onScroll={scroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        style={[styles.scroll, scrollsDown]}
        contentContainerStyle={styles.hours}
      >
        <HoursOfDays
          days={facts.days}
          paper={paper}
          firstHour={firstHour}
          isTight={isTight}
          isShown={isShown}
          hasShade
          carrying={carrying}
          scroller={scroller}
          openEvent={openEvent}
          onOpenEvent={onOpenEvent}
        />
        <RoomForCover />
      </ScrollView>
      {isShown ? <CaretInSight paper={paper} parts={inSight} /> : null}
    </View>
  );
});

const useStyles = stylesFrom(({ edges, spacing }) => ({
  week: { flex: 1, minHeight: 0 },
  scroll: { flex: 1 },
  hours: {
    paddingLeft: spacing.close,
    paddingRight: spacing.edge,
    paddingBottom: edges.bottom + spacing.pageEnd,
  },
}));
