import { calendarLayout, tapOnCalendar } from "@foyer/shared";
import { type ReactNode, useMemo, useState } from "react";
import { useLayout } from "../design/styles";
import { sizes } from "../design/tokens";
import { pageIdOf, sizeOf } from "../page/open-page";
import { PageBesideList } from "../page/page-beside-list";
import { PageFitContext, type PageFitting } from "../page/page-fit";
import { PageView } from "../page/page-view";
import type { Point } from "../page/sheet-camera";
import { useHousehold } from "../shell/household";
import { useOpenItem } from "../shell/layers";
import { AddToDay } from "./add-to-day";
import { AroundCalendarPage } from "./around-page";
import { CalendarLabels } from "./calendar-labels";
import { CalendarTitleRow } from "./calendar-title-row";
import { type CalendarView, calendarPage } from "./calendar-view";
import { allDayOn, countOnDay, moreInHead, weekDaysInk, weekStickers } from "./day-stickers";
import { ConnectGooglePrompt } from "./google-calendar-views";

/** The Calendar on a week: its page alone under its title, as wide as the view on a wide screen,
 *  and on a phone its days' columns as tall as the room from the view's day, moving along to the
 *  others. Tapping a day's number opens the day, and tapping in a day's column adds to it there.
 *  Each day's ink shows in its column, under the week's own, and what's written wholly within a
 *  column goes on its day's page. */
export function CalendarWeek({
  view,
  today,
  onView,
}: {
  view: CalendarView;
  today: string;
  onView: (view: CalendarView) => void;
}) {
  const { state, sync } = useHousehold();
  const { wide } = useLayout();
  const openItem = useOpenItem();
  const [adding, setAdding] = useState<{ date: string; time: number | null } | null>(null);
  const page = calendarPage(view);
  const pageId = pageIdOf(page);
  const size = sizeOf(page, state.pages);
  const layout = calendarLayout(pageId, size);
  const open = (itemId: string) => {
    setAdding(null);
    openItem(itemId);
  };
  const tapDay = (at: Point) => {
    const tapped = tapOnCalendar(pageId, size, at);
    if (tapped !== null) setAdding(tapped);
  };
  const borrowed =
    page.kind === "week" ? weekStickers(page.monday, state.stickers.values(), state.items) : [];
  const monday = page.kind === "week" ? page.monday : null;
  const daysInk = useMemo(() => (monday === null ? [] : weekDaysInk(monday)), [monday]);
  const column = layout?.days.find(({ date }) => date === view.date)?.box;

  const pageView = (
    <PageView
      page={page}
      ruling={layout?.ruling}
      onOpenItem={open}
      onTapPage={tapDay}
      borrowed={borrowed}
      inkFrom={daysInk}
      around={layout ? <AroundCalendarPage layout={layout} held={!wide} /> : null}
    >
      {layout ? (
        <CalendarLabels
          layout={layout}
          today={today}
          countOn={(date) => countOnDay(date, state.items.values(), state.stickers.values())}
          allDayOn={(date) => allDayOn(date, state.stickers.values())}
          moreOn={(date) => moreInHead(date, state.stickers.values())}
          onOpenDay={(date) => onView({ span: "day", date })}
        />
      ) : null}
    </PageView>
  );

  return (
    <PageBesideList
      kind="day"
      beside={false}
      title={<CalendarTitleRow view={view} today={today} onView={onView} />}
      list={
        <>
          <ConnectGooglePrompt />
          {adding ? (
            <AddToDay
              key={`${adding.date} ${adding.time}`}
              date={adding.date}
              time={adding.time}
              state={state}
              sync={sync}
              onClose={() => setAdding(null)}
            />
          ) : null}
        </>
      }
    >
      <WeekFitted onPhone={!wide} from={column?.x ?? 0} down={column?.height}>
        {pageView}
      </WeekFitted>
    </PageBesideList>
  );
}

/** A week's page whole, with room for the hours beside it, or on a phone its days' columns as tall
 *  as the room, without the band below them, opened `from` a day's column, with the hours beside
 *  the room's edge and the rest of the week off the right edge, to move along. */
function WeekFitted({
  onPhone,
  from,
  down,
  children,
}: {
  onPhone: boolean;
  from: number;
  down: number | undefined;
  children: ReactNode;
}) {
  const { width, gap } = sizes.aroundPage.hours;
  const fitting = useMemo<PageFitting>(
    () =>
      onPhone
        ? { fit: "height", aside: width + gap, down, from }
        : { fit: "page", aside: width + gap },
    [onPhone, width, gap, down, from],
  );
  return <PageFitContext value={fitting}>{children}</PageFitContext>;
}
