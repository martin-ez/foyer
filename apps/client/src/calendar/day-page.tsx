import { calendarLayout, tapOnCalendar } from "@foyer/shared";
import { type ReactNode, useMemo } from "react";
import { useLayout } from "../design/styles";
import { sizes } from "../design/tokens";
import { addDays } from "../page/calendar-date";
import { type OpenPage, pageIdOf, sizeOf } from "../page/open-page";
import { PageBesideList } from "../page/page-beside-list";
import { PageFitContext, type PageFitting } from "../page/page-fit";
import { PageView } from "../page/page-view";
import type { Point } from "../page/sheet-camera";
import { useHousehold } from "../shell/household";
import { AroundCalendarPage } from "./around-page";
import { CalendarLabels } from "./calendar-labels";
import { allDayOn, countOnDay, moreInHead } from "./day-stickers";
import type { TappedOnDay } from "./opened-on-day";

type DayPageProps = {
  day: string;
  today: string;
  onOpenItem: (itemId: string) => void;
  onAddAt: (tapped: TappedOnDay) => void;
  onShow: (date: string) => void;
};

/** A day's page, under its bar beside the view's list on a wide screen, where it can take the
 *  whole width and then turns to the next day from its edge. */
export function DayBesideList({
  title,
  list,
  spread,
  onSpread,
  ...page
}: DayPageProps & {
  title: ReactNode;
  list: ReactNode;
  spread: boolean;
  onSpread: (spread: boolean) => void;
}) {
  const { state } = useHousehold();
  return (
    <PageBesideList
      kind="day"
      title={title}
      list={list}
      page={sizeOf({ kind: "day", date: page.day }, state.pages)}
      spread={spread}
      onSpread={onSpread}
      onTurn={() => page.onShow(addDays(page.day, 1))}
    >
      <DayPage {...page} />
    </PageBesideList>
  );
}

/** A day's page on a phone, under the view's title: as tall as the room, or as wide when the room
 *  is wider, with its hours beside its left edge and the rest of it off the right edge, to move
 *  along. */
export function DayOnPhone(page: DayPageProps) {
  const { margin } = useLayout();
  const { width, gap } = sizes.aroundPage.hours;
  const fitting = useMemo<PageFitting>(
    () => ({ fit: "height", aside: margin + width + gap }),
    [margin, width, gap],
  );
  return (
    <PageFitContext value={fitting}>
      <DayPage {...page} />
    </PageFitContext>
  );
}

function DayPage({ day, today, onOpenItem, onAddAt, onShow }: DayPageProps) {
  const { state } = useHousehold();
  const page: OpenPage = { kind: "day", date: day };
  const pageId = pageIdOf(page);
  const size = sizeOf(page, state.pages);
  const layout = calendarLayout(pageId, size);
  const tap = (at: Point) => {
    const tapped = tapOnCalendar(pageId, size, at);
    if (tapped !== null) onAddAt(tapped);
  };
  return (
    <PageView
      page={page}
      ruling={layout?.ruling}
      onOpenItem={onOpenItem}
      onTapPage={tap}
      around={layout ? <AroundCalendarPage layout={layout} /> : null}
    >
      {layout ? (
        <CalendarLabels
          layout={layout}
          today={today}
          countOn={(date) => countOnDay(date, state.items.values(), state.stickers.values())}
          allDayOn={(date) => allDayOn(date, state.stickers.values())}
          moreOn={(date) => moreInHead(date, state.stickers.values())}
          onOpenDay={onShow}
        />
      ) : null}
    </PageView>
  );
}
