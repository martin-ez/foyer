import { dayPageId, firstDayOfWeek } from "@foyer/shared";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, Platform, StyleSheet, View } from "react-native";
import { monthDays } from "../cards/card-contents";
import { useFollowInk } from "../ink/page-ink";
import { addDays, describeMonth, monthOf } from "../page/calendar-date";
import { pullAfterPoints } from "../page/paper-pull";
import { moveEasing, moveMilliseconds } from "../shell/cards-move";
import { useHousehold } from "../shell/household";
import { pulledAway } from "../shell/sheet-place";
import { DayTasks, listedItems } from "../today/day-tasks";
import { eventTodayShows } from "../today/today-event";
import { TodayEventTicket } from "../today/today-event-ticket";
import { CalendarMonth } from "./calendar-month";
import { weekDays } from "./calendar-title";
import { CalendarTitleRow } from "./calendar-title-row";
import type { CalendarView } from "./calendar-view";
import { CalendarWeek } from "./calendar-week";
import { DayOnPhone } from "./day-page";
import { countOnDay, eventsOnDay } from "./day-stickers";
import { ConnectGooglePrompt } from "./google-calendar-views";
import { useOpenedOnDay } from "./opened-on-day";
import { dayPageLine, type Paper, paperOf, withPaper } from "./paper-pile";
import { PapersOverList } from "./papers-over-list";
import { type PileFace, weekInSmall } from "./pile-card";
import { useMinute } from "./use-minute";

const useNativeDriver = Platform.OS !== "web";

/** The Calendar on a phone: the list of the view's day, which swiping sideways moves a day, with
 *  the day's page, its week or its month laid over it from the pile in the corner. Whichever
 *  paper lies there moves the list's day along with it. */
export function CalendarOnPhone({
  view,
  today,
  onView,
}: {
  view: CalendarView;
  today: string;
  onView: (view: CalendarView) => void;
}) {
  const day = view.date;
  const faces = usePileFaces(day, today);
  return (
    <PapersOverList
      onDesk={paperOf(view)}
      faces={faces}
      list={<DayList day={day} today={today} onView={onView} />}
      paperView={(paper) => <PaperView paper={paper} day={day} today={today} onView={onView} />}
      onLay={(paper) => onView(withPaper(view, paper))}
    />
  );
}

function PaperView({
  paper,
  day,
  today,
  onView,
}: {
  paper: Paper;
  day: string;
  today: string;
  onView: (view: CalendarView) => void;
}) {
  if (paper === "week")
    return <CalendarWeek view={{ span: "week", date: day }} today={today} onView={onView} />;
  if (paper === "month") {
    return <CalendarMonth view={{ span: "month", date: day }} today={today} onView={onView} />;
  }
  return <DayPaper day={day} today={today} onView={onView} />;
}

/** The day's page laid over its list, under the list's own title row. */
function DayPaper({
  day,
  today,
  onView,
}: {
  day: string;
  today: string;
  onView: (view: CalendarView) => void;
}) {
  const opened = useOpenedOnDay();
  const show = (next: CalendarView) => {
    opened.stopAdding();
    onView(next);
  };
  return (
    <View style={styles.fill}>
      <CalendarTitleRow view={{ span: "day", date: day, page: true }} today={today} onView={show} />
      {opened.shown}
      <DayOnPhone
        day={day}
        today={today}
        onOpenItem={opened.open}
        onAddAt={opened.addAt}
        onShow={(date) => show({ span: "day", date, page: true })}
      />
    </View>
  );
}

/** The day's list, under its title row, with Today's event above today's tasks. */
function DayList({
  day,
  today,
  onView,
}: {
  day: string;
  today: string;
  onView: (view: CalendarView) => void;
}) {
  const opened = useOpenedOnDay();
  const show = (next: CalendarView) => {
    opened.stopAdding();
    onView(next);
  };
  return (
    <View style={styles.fill}>
      <CalendarTitleRow view={{ span: "day", date: day }} today={today} onView={show} />
      <SwipesDays onStep={(steps) => show({ span: "day", date: addDays(day, steps) })}>
        <ConnectGooglePrompt />
        {opened.shown}
        {day === today ? (
          <TodayList today={today} onOpenItem={opened.open} />
        ) : (
          <DayTasks day={day} today={today} onOpenItem={opened.open} />
        )}
      </SwipesDays>
    </View>
  );
}

function TodayList({ today, onOpenItem }: { today: string; onOpenItem: (itemId: string) => void }) {
  const { state } = useHousehold();
  const now = useMinute();
  const event = eventTodayShows(listedItems(state), new Date(now));
  return (
    <DayTasks
      day={today}
      today={today}
      before={
        event ? (
          <TodayEventTicket
            shown={event}
            space={state.spaces.find(({ id }) => id === event.event.spaceId)}
            onOpen={() => onOpenItem(event.event.id)}
          />
        ) : null
      }
      onOpenItem={onOpenItem}
    />
  );
}

/** Moves `children` sideways under a finger, and once it's pulled far enough, on by a day in the
 *  way it went: out at one side, and the next day's in from the other. */
function SwipesDays({
  onStep,
  children,
}: {
  onStep: (steps: number) => void;
  children: ReactNode;
}) {
  const [x] = useState(() => new Animated.Value(0));
  const width = useRef(0);
  const latestStep = useRef(onStep);
  latestStep.current = onStep;
  const swipes = useMemo(() => {
    const slide = (toValue: number, then?: () => void) =>
      Animated.timing(x, {
        toValue,
        duration: moveMilliseconds,
        easing: moveEasing,
        useNativeDriver,
      }).start(({ finished }) => {
        if (finished) then?.();
      });
    const letGo = (dx: number, speed: number) => {
      const across = width.current;
      if (!pulledAway(Math.abs(dx), across, Math.sign(dx) * speed)) {
        slide(0);
        return;
      }
      const steps = dx < 0 ? 1 : -1;
      slide(-steps * across, () => {
        latestStep.current(steps);
        x.setValue(steps * across);
        slide(0);
      });
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        Math.abs(dx) > pullAfterPoints && Math.abs(dx) > Math.abs(dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dx }) => x.setValue(dx),
      onPanResponderRelease: (_, { dx, vx }) => letGo(dx, vx),
      onPanResponderTerminate: () => slide(0),
    });
  }, [x]);
  return (
    <View
      style={[styles.fill, styles.clipped]}
      onLayout={({ nativeEvent }) => {
        width.current = nativeEvent.layout.width;
      }}
      {...swipes.panHandlers}
    >
      <Animated.View style={[styles.fill, { transform: [{ translateX: x }] }]}>
        {children}
      </Animated.View>
    </View>
  );
}

/** What each paper's card in the pile shows for `day`: the day's page with its events and whether
 *  it's written on, whose ink the device pulls while the pile shows it; the day's week; and its
 *  month. */
function usePileFaces(day: string, today: string): Record<Paper, PileFace> {
  const { state, sync } = useHousehold();
  const pageId = dayPageId(day);
  useFollowInk(pageId, sync, false);
  const events = eventsOnDay(day, state.items, state.stickers.values());
  const writtenOn = [...state.strokes.values()].some((stroke) => stroke.pageId === pageId);
  const countOn = (date: string) => {
    const { tasks, events } = countOnDay(date, state.items.values(), state.stickers.values());
    return tasks + events;
  };
  const month = monthOf(day);
  return {
    page: {
      paper: "page",
      line: dayPageLine(events, writtenOn),
      stickers: events.length,
      writtenOn,
    },
    week: { paper: "week", line: weekDays(day, false), days: weekInSmall(day, today, countOn) },
    month: {
      paper: "month",
      line: describeMonth(month),
      weekdays: weekdayInitials(day),
      days: monthDays(month, listedItems(state), today),
    },
  };
}

function weekdayInitials(day: string): string[] {
  const monday = firstDayOfWeek(day);
  const narrow = new Intl.DateTimeFormat(undefined, { weekday: "narrow" });
  return Array.from({ length: 7 }, (_, index) => {
    const [year = 0, month = 1, date = 1] = addDays(monday, index).split("-").map(Number);
    return narrow.format(new Date(year, month - 1, date));
  });
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clipped: { overflow: "hidden" },
});
