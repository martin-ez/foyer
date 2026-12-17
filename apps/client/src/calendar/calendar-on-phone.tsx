import { dayPageId, firstDayOfWeek } from "@foyer/shared";
import { memo, type ReactNode, useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, View } from "react-native";
import { monthDays } from "../cards/card-contents";
import { useFollowInk } from "../ink/page-ink";
import { addDays, describeMonth, monthOf } from "../page/calendar-date";
import { pullAfterPoints } from "../page/paper-pull";
import { ignoreTheClickAfterASwipe } from "../shell/click-after-swipe";
import { useHousehold } from "../shell/household";
import { useOpenItem } from "../shell/layers";
import { type CardWords, PapersOverList } from "../shell/papers-over-list";
import { Printed } from "../shell/printed";
import { pulledAway } from "../shell/sheet-place";
import { listedItems } from "../tasks/task-lists";
import { DayTasks } from "../today/day-tasks";
import { eventTodayShows } from "../today/today-event";
import { TodayEventTicket, useEventTicket } from "../today/today-event-ticket";
import { todayTitle } from "../today/today-title";
import { CalendarMonth } from "./calendar-month";
import { weekDays } from "./calendar-title";
import { CalendarTitleRow } from "./calendar-title-row";
import type { CalendarView } from "./calendar-view";
import { CalendarWeek } from "./calendar-week";
import { DayOnPhone } from "./day-page";
import { countOnDay, eventsOnDay } from "./day-stickers";
import { Moving, useAhead, usePinchMoves, useSwipeAlong } from "./moving";
import { dayPageLine, type Paper, paperOf, papers, withPaper } from "./paper-pile";
import { PileCard, type PileFace, paperNames } from "./pile-card";
import { useMinute } from "./use-minute";
import { weekInSmall } from "./week-in-small";

/** The Calendar on a phone: the view's day's list, which a sideways swipe moves a day, under the
 *  day's page, week or month laid from the pile in the corner, or swapped as two fingers move
 *  between them. The paper lying there moves the list's day with it, and renders only as it does. */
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
  const { zooming } = usePinchMoves();
  const latestOnView = useRef(onView);
  latestOnView.current = onView;
  const [show] = useState(() => (next: CalendarView) => latestOnView.current(next));
  return (
    <PapersOverList
      papers={papers}
      home="month"
      besideList="page"
      onDesk={paperOf(view)}
      words={wordsOf(faces)}
      card={(paper, width) => <PileCard face={faces[paper]} width={width} />}
      list={<DayList day={day} today={today} onView={onView} />}
      paperView={(paper) => <PaperView paper={paper} day={day} today={today} onView={show} />}
      swaps={zooming}
      onLay={(paper) => onView(withPaper(view, paper))}
    />
  );
}

const PaperView = memo(function PaperView({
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
});

function DayPaper({
  day,
  today,
  onView,
}: {
  day: string;
  today: string;
  onView: (view: CalendarView) => void;
}) {
  const open = useOpenItem();
  const named = todayTitle(day, today);
  return (
    <DayOnPhone
      day={day}
      today={today}
      name={named.title}
      where={named.subtitle}
      above={
        <CalendarTitleRow
          view={{ span: "day", date: day, page: true }}
          today={today}
          onView={onView}
        />
      }
      onOpenItem={open}
      onShow={(date) => onView({ span: "day", date, page: true })}
      onView={onView}
    />
  );
}

function DayList({
  day,
  today,
  onView,
}: {
  day: string;
  today: string;
  onView: (view: CalendarView) => void;
}) {
  const open = useOpenItem();
  const ahead = useAhead();
  const step = (steps: number) =>
    onView({ span: "day", date: addDays(ahead({ span: "day", date: day }).date, steps) });
  return (
    <View style={styles.fill}>
      <CalendarTitleRow view={{ span: "day", date: day }} today={today} onView={onView} />
      <SwipesDays onStep={step}>
        <Printed>
          <Moving>
            {day === today ? (
              <TodayList today={today} onOpenItem={open} />
            ) : (
              <DayTasks day={day} today={today} onOpenItem={open} />
            )}
          </Moving>
        </Printed>
      </SwipesDays>
    </View>
  );
}

function TodayList({ today, onOpenItem }: { today: string; onOpenItem: (itemId: string) => void }) {
  const { state } = useHousehold();
  const now = useMinute();
  const { shown: event, ended } = useEventTicket(
    eventTodayShows(listedItems(state), new Date(now)),
  );
  return (
    <DayTasks
      day={today}
      today={today}
      before={
        event ? (
          <TodayEventTicket
            shown={event}
            ended={ended}
            space={state.spaces.find(({ id }) => id === event.event.spaceId)}
            onOpen={() => onOpenItem(event.event.id)}
          />
        ) : null
      }
      onOpenItem={onOpenItem}
    />
  );
}

function SwipesDays({
  onStep,
  children,
}: {
  onStep: (steps: number) => void;
  children: ReactNode;
}) {
  const width = useRef(0);
  const latestStep = useRef(onStep);
  latestStep.current = onStep;
  const along = useSwipeAlong();
  const latestAlong = useRef(along);
  latestAlong.current = along;
  const swipes = useMemo(() => {
    const share = (dx: number) => (width.current > 0 ? dx / width.current : 0);
    const letGo = (dx: number, speed: number) => {
      if (!pulledAway(Math.abs(dx), width.current, Math.sign(dx) * speed)) {
        latestAlong.current.release();
        return;
      }
      latestStep.current(dx < 0 ? 1 : -1);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) =>
        Math.abs(dx) > pullAfterPoints && Math.abs(dx) > Math.abs(dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, { dx }) => latestAlong.current.follow(share(dx)),
      onPanResponderRelease: (_, { dx, vx }) => {
        ignoreTheClickAfterASwipe();
        letGo(dx, vx);
      },
      onPanResponderTerminate: () => latestAlong.current.release(),
    });
  }, []);
  return (
    <View
      style={styles.fill}
      onLayout={({ nativeEvent }) => {
        width.current = nativeEvent.layout.width;
      }}
      {...swipes.panHandlers}
    >
      {children}
    </View>
  );
}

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

function wordsOf(faces: Record<Paper, PileFace>): Record<Paper, CardWords> {
  const words = (paper: Paper) => ({ name: paperNames[paper], line: faces[paper].line });
  return { page: words("page"), week: words("week"), month: words("month") };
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
});
