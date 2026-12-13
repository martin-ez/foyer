import { calendarLayout, tapOnCalendar } from "@foyer/shared";
import { type ReactNode, useMemo, useState } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { text, useLayout } from "../design/styles";
import { monthOf } from "../page/calendar-date";
import { type OpenPage, pageIdOf, sizeOf } from "../page/open-page";
import { type FittedPage, PageFitContext, type PageFitting } from "../page/page-fit";
import { PageToolsHolder } from "../page/page-tools";
import { PageView } from "../page/page-view";
import { useHousehold } from "../shell/household";
import { usePaperTravel } from "../shell/place-swipe";
import { AroundCalendarPage } from "./around-page";
import { CalendarLabels } from "./calendar-labels";
import { CalendarTitleRow } from "./calendar-title-row";
import type { CalendarView } from "./calendar-view";
import { DayBesideMonth, DayUnderMonth } from "./day-page";
import { allDayOn, countOnDay, monthStickers, moreInHead } from "./day-stickers";
import { monthHeightByWidth } from "./month-layout";
import { MovingPaper } from "./moving";
import { useOpenedOnDay } from "./opened-on-day";
import { otherEventsByDay } from "./painted-blocks";
import { PinchesBetweenPapers } from "./paper-pinch";

/** The Calendar on a month, with the view's day ringed and its page under it on a phone, which a tap
 *  lays over its list, or beside it on a desktop; tapping a day picks it and tapping it again opens
 *  it. On the iPad the month fills the view, and tapping a day opens it. */
export function CalendarMonth({
  view,
  today,
  onView,
}: {
  view: CalendarView;
  today: string;
  onView: (view: CalendarView) => void;
}) {
  const { device, margin } = useLayout();
  const travel = usePaperTravel(device !== "phone");
  const moving = travel?.moving;
  const travelling = moving
    ? {
        opacity: moving.opacity,
        transform: [{ translateX: moving.translateX }],
        zIndex: moving.zIndex,
      }
    : null;
  const opened = useOpenedOnDay();
  const [onDay, setOnDay] = useState(false);
  const show = (next: CalendarView) => {
    opened.stopAdding();
    onView(next);
  };
  const picked = view.date;
  const open = (date: string) => show({ span: "day", date });
  const picks = device !== "iPad";
  const tapDay = (date: string) => {
    if (picks && date !== picked && monthOf(date) === monthOf(picked)) {
      show({ span: "month", date });
    } else {
      open(date);
    }
  };
  const month = (
    <MonthPage
      month={monthOf(picked)}
      picked={picked}
      today={today}
      picks={picks}
      withTools={device !== "phone"}
      on={!onDay}
      onPointed={() => setOnDay(false)}
      onOpenItem={opened.open}
      onTapDay={tapDay}
      onView={show}
    />
  );
  const day = {
    day: picked,
    today,
    onOpenItem: opened.open,
    on: onDay,
    onPointed: () => setOnDay(true),
    onShow: open,
  };

  return (
    <PageToolsHolder inTitle>
      <View style={styles.fill}>
        <CalendarTitleRow view={view} today={today} onView={show} />
        {device === "phone" ? (
          <>
            {opened.shown}
            <MonthByWidth month={monthOf(picked)}>{month}</MonthByWidth>
            <DayUnderMonth
              {...day}
              onAddAt={() => show({ span: "day", date: picked, page: true })}
            />
          </>
        ) : device === "iPad" ? (
          <Animated.View style={[styles.fill, travelling]} onLayout={travel?.onLayout}>
            {opened.shown}
            <Text style={[text.detail, { paddingHorizontal: margin }]}>
              Writing here stays on this month.
            </Text>
            <MonthByWidth month={monthOf(picked)}>{month}</MonthByWidth>
          </Animated.View>
        ) : (
          <Animated.View style={[styles.beside, travelling]} onLayout={travel?.onLayout}>
            <View style={styles.fill}>
              {opened.shown}
              <MonthByWidth month={monthOf(picked)}>{month}</MonthByWidth>
            </View>
            <DayBesideMonth {...day} onAddAt={opened.addAt} />
          </Animated.View>
        )}
      </View>
    </PageToolsHolder>
  );
}

function MonthPage({
  month,
  picked,
  today,
  picks,
  withTools,
  on,
  onPointed,
  onOpenItem,
  onTapDay,
  onView,
}: {
  month: string;
  picked: string;
  today: string;
  picks: boolean;
  withTools: boolean;
  on: boolean;
  onPointed: () => void;
  onOpenItem: (itemId: string) => void;
  onTapDay: (date: string) => void;
  onView: (view: CalendarView) => void;
}) {
  const { state } = useHousehold();
  const { wide } = useLayout();
  const page: OpenPage = { kind: "month", month };
  const pageId = pageIdOf(page);
  const size = sizeOf(page, state.pages);
  const { width: pageWidth, height: pageHeight } = size;
  const layout = useMemo(
    () => calendarLayout(pageId, { width: pageWidth, height: pageHeight }),
    [pageId, pageWidth, pageHeight],
  );
  const otherEvents = state.otherEvents;
  const others = useMemo(
    () =>
      otherEventsByDay(
        otherEvents.values(),
        (layout?.days ?? []).map(({ date }) => date),
      ),
    [otherEvents, layout],
  );
  const countOn = (date: string) => {
    const { tasks, events } = countOnDay(date, state.items.values(), state.stickers.values());
    return { tasks, events: events + (others.get(date) ?? 0) };
  };
  const tap = (at: { x: number; y: number }) => {
    const tapped = tapOnCalendar(pageId, size, at);
    if (tapped !== null) onTapDay(tapped.date);
  };
  const dayAt = (date: string) => layout?.days.find((day) => day.date === date)?.box;
  return (
    <PinchesBetweenPapers
      view={{ span: "month", date: picked }}
      size={size}
      days={layout?.days}
      onView={onView}
    >
      <MovingPaper size={size} dayAt={dayAt}>
        <PageView
          page={page}
          ruling={layout?.ruling}
          borrowed={wide ? monthStickers(month, state.stickers.values()) : []}
          onOpenItem={onOpenItem}
          onTapPage={tap}
          around={layout ? <AroundCalendarPage layout={layout} picked={picked} /> : null}
          on={on}
          onPointed={onPointed}
          withTools={withTools}
        >
          {layout ? (
            <CalendarLabels
              layout={layout}
              today={today}
              countOn={countOn}
              allDayOn={(date) => allDayOn(date, state.stickers.values())}
              moreOn={(date) => moreInHead(date, state.stickers.values())}
              picked={picked}
              onPickDay={picks ? onTapDay : undefined}
              onOpenDay={onTapDay}
            />
          ) : null}
        </PageView>
      </MovingPaper>
    </PinchesBetweenPapers>
  );
}

function MonthByWidth({ month, children }: { month: string; children: ReactNode }) {
  const { state } = useHousehold();
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [fitted, setFitted] = useState<FittedPage | null>(null);
  const fitting = useMemo<PageFitting>(() => ({ fit: "page", onFitted: setFitted }), []);
  const size = sizeOf({ kind: "month", month }, state.pages);
  const aroundDesk = fitted ? Math.max(0, box.height - fitted.deskHeight) : 0;
  return (
    <View
      style={[styles.shrinks, { height: monthHeightByWidth(box.width, size) + aroundDesk }]}
      onLayout={({ nativeEvent }) => setBox(nativeEvent.layout)}
    >
      <PageFitContext value={fitting}>{children}</PageFitContext>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  beside: { flex: 1, flexDirection: "row" },
  shrinks: { flexShrink: 1 },
});
