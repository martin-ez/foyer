import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { captureDayOf } from "../capture/when-picking";
import { whenStill } from "../design/stillness";
import { useLayout } from "../design/styles";
import { BringListBack } from "../page/page-bar";
import type { Spread } from "../page/page-beside-list";
import { CaptureAtFoot, CaptureFrom } from "../shell/capture-place";
import { useInFront } from "../shell/in-front";
import { useLayOnArrival } from "../shell/place-swipe";
import { Printed } from "../shell/printed";
import { useToday } from "../shell/today";
import { DayTasks } from "../today/day-tasks";
import { todayTitle } from "../today/today-title";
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
import { CalendarMoves, Moving, useCalendarMoves } from "./moving";
import { useOpenedOnDay } from "./opened-on-day";
import { narrowedView, paperOf, withPaper } from "./paper-pile";

/** The household's calendar on a day, a week or a month, today's day when Foyer starts, kept while
 *  it runs and in its address: on a wide screen, a day's tasks beside its page, or a week's or a
 *  month's page, and on a phone, the day's list with the paper laid over it. */
export function CalendarScreen() {
  const asked = useLocalSearchParams<CalendarParams>();
  const [place, setPlace] = useState(() => calendarPlaceFrom(asked));
  const inFront = useInFront();
  const { wide } = useLayout();
  const newToday = useToday();
  const [today, setToday] = useState(newToday);
  const view: CalendarView = { span: place.span, date: place.date ?? today, page: place.page };
  const { go, moves } = useCalendarMoves(view, wide);
  const [daySpread, setDaySpread] = useState<Spread>("beside");
  const [laidWide, setLaidWide] = useState(wide);
  if (laidWide !== wide) {
    setLaidWide(wide);
    if (!wide) setPlace(calendarPlaceOf(narrowedView(view, daySpread !== "beside"), today));
  }
  useLayOnArrival(() => {
    if (!wide && paperOf(view) === null) setPlace(calendarPlaceOf(withPaper(view, "page"), today));
  });
  const show = (next: CalendarView) => {
    const place = calendarPlaceOf(next, today);
    go(next, () => setPlace(place));
  };
  useEffect(() => {
    const params = calendarParams(place);
    if (!inFront || sameParams(calendarParams(calendarPlaceFrom(asked)), params)) return;
    return whenStill(() => router.setParams(params));
  });
  const latest = useRef({ today, view, place, inFront });
  latest.current = { today, view, place, inFront };
  useEffect(() => {
    const { today, view, place, inFront } = latest.current;
    if (today === newToday) return;
    if (place.date !== null || !inFront) setToday(newToday);
    else go({ ...view, date: newToday }, () => setToday(newToday), true);
  }, [newToday, go]);
  return (
    <CalendarMoves moves={moves}>
      <CaptureFrom
        date={
          view.span === "day" ? view.date : (captureDayOf(view.span, view.date, today) ?? undefined)
        }
      />
      {!wide ? (
        <CalendarOnPhone view={view} today={today} onView={show} />
      ) : view.span === "day" ? (
        <CalendarDay day={view.date} today={today} onSpread={setDaySpread} onView={show} />
      ) : view.span === "month" ? (
        <CalendarMonth view={view} today={today} onView={show} />
      ) : (
        <CalendarWeek view={view} today={today} onView={show} />
      )}
    </CalendarMoves>
  );
}

function CalendarDay({
  day,
  today,
  onSpread,
  onView,
}: {
  day: string;
  today: string;
  onSpread: (spread: Spread) => void;
  onView: (view: CalendarView) => void;
}) {
  const { margin } = useLayout();
  const [spread, setSpread] = useState<Spread>("beside");
  const opened = useOpenedOnDay();
  const named = todayTitle(day, today);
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
      onView={show}
      title={
        <CalendarTitleRow
          view={{ span: "day", date: day }}
          today={today}
          before={spread !== "beside" ? <BringListBack kind="day" /> : undefined}
          onView={show}
        />
      }
      list={
        <>
          <Printed>
            <Moving>
              {opened.shown}
              <DayTasks day={day} today={today} onOpenItem={opened.open} />
            </Moving>
          </Printed>
          {spread !== "beside" ? null : <CaptureAtFoot inset={margin} />}
        </>
      }
      name={named.title}
      where={named.subtitle}
      onSpread={(spread) => {
        setSpread(spread);
        onSpread(spread);
      }}
    />
  );
}
