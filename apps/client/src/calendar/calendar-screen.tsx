import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useLayout } from "../design/styles";
import { localToday } from "../page/calendar-date";
import { BringListBack } from "../page/page-bar";
import { CaptureAtFoot, CaptureFrom } from "../shell/capture-place";
import { useInFront } from "../shell/in-front";
import { DayTasks } from "../today/day-tasks";
import {
  type CalendarParams,
  calendarParams,
  calendarPlaceFrom,
  calendarPlaceOf,
  sameParams,
} from "./calendar-address";
import { CalendarMonth } from "./calendar-month";
import { CalendarOnPhone } from "./calendar-on-phone";
import { CalendarTitleRow } from "./calendar-title-row";
import type { CalendarView } from "./calendar-view";
import { CalendarWeek } from "./calendar-week";
import { DayBesideList } from "./day-page";
import { ConnectGooglePrompt } from "./google-calendar-views";
import { useOpenedOnDay } from "./opened-on-day";
import { useMinute } from "./use-minute";

/** The household's calendar on a day, a week or a month, today's day when Foyer starts, kept while
 *  it runs and in its address: on a wide screen, a day's tasks beside its page, or a week's or a
 *  month's page, and on a phone, the day's list with the paper laid over it. */
export function CalendarScreen() {
  const asked = useLocalSearchParams<CalendarParams>();
  const [place, setPlace] = useState(() => calendarPlaceFrom(asked));
  const inFront = useInFront();
  const { wide } = useLayout();
  const now = useMinute();
  const today = localToday(new Date(now));
  const view: CalendarView = { span: place.span, date: place.date ?? today, page: place.page };
  const show = (next: CalendarView) => setPlace(calendarPlaceOf(next, today));
  useEffect(() => {
    const params = calendarParams(place);
    if (inFront && !sameParams(calendarParams(calendarPlaceFrom(asked)), params)) {
      router.setParams(params);
    }
  });
  return (
    <>
      <CaptureFrom date={view.span === "day" ? view.date : undefined} />
      {!wide ? (
        <CalendarOnPhone view={view} today={today} onView={show} />
      ) : view.span === "day" ? (
        <CalendarDay day={view.date} today={today} onView={show} />
      ) : view.span === "month" ? (
        <CalendarMonth view={view} today={today} onView={show} />
      ) : (
        <CalendarWeek view={view} today={today} onView={show} />
      )}
    </>
  );
}

function CalendarDay({
  day,
  today,
  onView,
}: {
  day: string;
  today: string;
  onView: (view: CalendarView) => void;
}) {
  const { margin } = useLayout();
  const [spread, setSpread] = useState(false);
  const opened = useOpenedOnDay();
  const show = (next: CalendarView) => {
    opened.stopAdding();
    onView(next);
  };
  return (
    <DayBesideList
      day={day}
      today={today}
      onOpenItem={opened.open}
      onAddAt={opened.addAt}
      onShow={(date) => show({ span: "day", date })}
      title={
        <CalendarTitleRow
          view={{ span: "day", date: day }}
          today={today}
          before={
            spread ? <BringListBack kind="day" onPress={() => setSpread(false)} /> : undefined
          }
          onView={show}
        />
      }
      list={
        <>
          <ConnectGooglePrompt />
          {opened.shown}
          <DayTasks day={day} today={today} onOpenItem={opened.open} />
          {spread ? null : <CaptureAtFoot inset={margin} />}
        </>
      }
      spread={spread}
      onSpread={setSpread}
    />
  );
}
