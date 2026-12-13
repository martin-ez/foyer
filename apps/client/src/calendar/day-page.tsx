import { calendarLayout, dayColumn, tapOnCalendar } from "@foyer/shared";
import { type ReactNode, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useLayout } from "../design/styles";
import { sizes } from "../design/tokens";
import { addDays } from "../page/calendar-date";
import { type OpenPage, pageIdOf, sizeOf } from "../page/open-page";
import { PageBesideList, type Spread } from "../page/page-beside-list";
import { PageFitContext, type PageFitting } from "../page/page-fit";
import { PageUnderTitle } from "../page/page-under-title";
import { PageView } from "../page/page-view";
import type { Point } from "../page/sheet-camera";
import { useHousehold } from "../shell/household";
import { AroundCalendarPage } from "./around-page";
import { CalendarLabels } from "./calendar-labels";
import type { CalendarView } from "./calendar-view";
import { allDayOn, countOnDay, moreInHead } from "./day-stickers";
import { dayBesideMonthWidth } from "./month-layout";
import { Moving, MovingPaper, useAhead } from "./moving";
import type { TappedOnDay } from "./opened-on-day";
import { PaintedEvents } from "./painted-events";
import { PinchesBetweenPapers } from "./paper-pinch";

type DayPageProps = {
  day: string;
  today: string;
  onOpenItem: (itemId: string) => void;
  onAddAt: (tapped: TappedOnDay) => void;
  onShow: (date: string) => void;
};

/** A day's page, under its bar beside the view's list on a wide screen, with its hours beside it,
 *  where it can take the whole width and then turns to the next day from its edge. Pinched from
 *  beside the list, it gathers into its week. */
export function DayBesideList({
  title,
  name,
  where,
  list,
  onSpread,
  onView,
  ...page
}: DayPageProps & {
  onView: (view: CalendarView) => void;
  title: ReactNode;
  /** What the day is called, and its date where that says more, which the strip says while its
   *  page is edge to edge. */
  name: string;
  where?: string;
  list: ReactNode;
  onSpread: (spread: Spread) => void;
}) {
  const { state } = useHousehold();
  const ahead = useAhead();
  const { width, gap } = sizes.aroundPage.hours;
  const size = sizeOf({ kind: "day", date: page.day }, state.pages);
  return (
    <PageBesideList
      kind="day"
      title={title}
      list={list}
      page={size}
      aside={width + gap}
      name={name}
      where={where}
      onSpread={onSpread}
      onTurn={() => page.onShow(addDays(ahead({ span: "day", date: page.day }).date, 1))}
    >
      <PinchesBetweenPapers view={{ span: "day", date: page.day }} size={size} onView={onView}>
        <MovingPaper size={size}>
          <DayPage {...page} />
        </MovingPaper>
      </PinchesBetweenPapers>
    </PageBesideList>
  );
}

/** A day's page on a phone, under what's `above` it, such as the view's title: as tall as the room,
 *  or as wide when it's wider, with its hours at its left and the rest off the right edge. Two
 *  fingers spread it over what's above, to the screen's edges, or pinch it into its week. */
export function DayOnPhone({
  above,
  name,
  where,
  onView,
  ...page
}: DayPageProps & {
  onView: (view: CalendarView) => void;
  above: ReactNode;
  /** What the day is called, and its date where that says more, which the strip says while its
   *  page is edge to edge. */
  name: string;
  where?: string;
}) {
  const { state } = useHousehold();
  const { margin } = useLayout();
  const { width, gap } = sizes.aroundPage.hours;
  const size = sizeOf({ kind: "day", date: page.day }, state.pages);
  return (
    <PageUnderTitle
      kind="day"
      name={name}
      where={where}
      size={size}
      fit="height"
      aside={margin + width + gap}
      above={above}
    >
      <PinchesBetweenPapers
        view={{ span: "day", date: page.day, page: true }}
        size={size}
        onView={onView}
      >
        <MovingPaper size={size}>
          <DayPage {...page} />
        </MovingPaper>
      </PinchesBetweenPapers>
    </PageUnderTitle>
  );
}

type WithMonth = { on: boolean; onPointed: () => void };

/** The picked day's page under its month on a phone, without its tools: its left column as
 *  wide as the room, with its hours beside it and the rest of it off the right edge. */
export function DayUnderMonth(page: DayPageProps & WithMonth) {
  const { margin } = useLayout();
  const { width, gap } = sizes.aroundPage.hours;
  const fitting = useMemo<PageFitting>(
    () => ({ fit: "width", aside: margin + width + gap, across: dayColumn.width }),
    [margin, width, gap],
  );
  return (
    <View style={[styles.fill, { marginRight: margin }]}>
      <PageFitContext value={fitting}>
        <Moving>
          <DayPage {...page} withTools={false} />
        </Moving>
      </PageFitContext>
    </View>
  );
}

/** The picked day's page beside its month on a desktop, without its tools: as tall as the
 *  room, its left column alone, with its hours beside it. */
export function DayBesideMonth(page: DayPageProps & WithMonth) {
  const { state } = useHousehold();
  const { margin } = useLayout();
  const [height, setHeight] = useState(0);
  const { width: hours, gap } = sizes.aroundPage.hours;
  const aside = hours + gap;
  const fitting = useMemo<PageFitting>(() => ({ fit: "height", aside }), [aside]);
  const size = sizeOf({ kind: "day", date: page.day }, state.pages);
  return (
    <View
      style={{ width: dayBesideMonthWidth(height, size, aside), marginRight: margin }}
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
    >
      {height > 0 ? (
        <PageFitContext value={fitting}>
          <Moving>
            <DayPage {...page} withTools={false} />
          </Moving>
        </PageFitContext>
      ) : null}
    </View>
  );
}

function DayPage({
  day,
  today,
  onOpenItem,
  onAddAt,
  onShow,
  on,
  onPointed,
  withTools,
}: DayPageProps & Partial<WithMonth> & { withTools?: boolean }) {
  const { state } = useHousehold();
  const page: OpenPage = { kind: "day", date: day };
  const pageId = pageIdOf(page);
  const size = sizeOf(page, state.pages);
  const { width: pageWidth, height: pageHeight } = size;
  const layout = useMemo(
    () => calendarLayout(pageId, { width: pageWidth, height: pageHeight }),
    [pageId, pageWidth, pageHeight],
  );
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
      on={on}
      onPointed={onPointed}
      withTools={withTools}
    >
      {layout ? <PaintedEvents layout={layout} /> : null}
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

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
