import { calendarLayout, tapOnCalendar } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "../design/buttons";
import { useLayout } from "../design/styles";
import { openNote } from "../notebook/open-note";
import { localToday } from "../page/calendar-date";
import { pageIdOf, sizeOf } from "../page/open-page";
import { BringListBack } from "../page/page-bar";
import { PageBesideList } from "../page/page-beside-list";
import { PageView } from "../page/page-view";
import type { Point } from "../page/sheet-camera";
import { CaptureAtFoot } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { Arrows, TitleRow } from "../shell/title-row";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks } from "../tasks/task-lists";
import { DayTasks } from "../today/day-tasks";
import { AddToDay } from "./add-to-day";
import { AroundCalendarPage } from "./around-page";
import { CalendarLabels } from "./calendar-labels";
import { calendarTitle, showsToday } from "./calendar-title";
import { type CalendarView, calendarPage, stepCalendar } from "./calendar-view";
import { DayBesideList, DayOnPhone } from "./day-page";
import { allDayOn, countOnDay, monthStickers, moreInHead, weekStickers } from "./day-stickers";
import { EventsPanel } from "./events-panel";
import { ConnectGooglePrompt } from "./google-calendar-views";
import { useOpenedOnDay } from "./opened-on-day";
import { SpanSwitch } from "./span-switch";
import { useMinute } from "./use-minute";

/** The household's calendar, open on today's day: the day's tasks beside its page on a wide
 *  screen, or its page alone on a phone; or a week's or a month's page under the upcoming events.
 *  Tapping an empty spot on a page adds something there, and a tapped sticker opens its item. */
export function CalendarScreen() {
  const [view, setView] = useState<CalendarView>(() => ({ span: "day", date: localToday() }));
  const now = useMinute();
  const today = localToday(new Date(now));
  if (view.span === "day") return <CalendarDay day={view.date} today={today} onView={setView} />;
  return <CalendarPages view={view} today={today} onView={setView} />;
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
  const { wide, margin } = useLayout();
  const [spread, setSpread] = useState(false);
  const opened = useOpenedOnDay();
  const show = (next: CalendarView) => {
    opened.stopAdding();
    onView(next);
  };
  const showDay = (date: string) => show({ span: "day", date });
  const title = (
    <CalendarTitleRow
      view={{ span: "day", date: day }}
      today={today}
      before={
        wide && spread ? <BringListBack kind="day" onPress={() => setSpread(false)} /> : undefined
      }
      onView={show}
    />
  );
  const page = {
    day,
    today,
    onOpenItem: opened.open,
    onAddAt: opened.addAt,
    onShow: showDay,
  };

  if (!wide) {
    return (
      <View style={styles.fill}>
        {title}
        <ConnectGooglePrompt />
        {opened.shown}
        <DayOnPhone {...page} />
      </View>
    );
  }
  return (
    <DayBesideList
      {...page}
      title={title}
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

function CalendarPages({
  view,
  today,
  onView,
}: {
  view: CalendarView;
  today: string;
  onView: (view: CalendarView) => void;
}) {
  const { state, sync } = useHousehold();
  const [opened, setOpened] = useState<string | "new" | null>(null);
  const [adding, setAdding] = useState<{ date: string; time: number | null } | null>(null);
  const page = calendarPage(view);
  const pageId = pageIdOf(page);
  const size = sizeOf(page, state.pages);
  const layout = calendarLayout(pageId, size);
  const { wide } = useLayout();
  const openedItem = opened === null || opened === "new" ? undefined : state.items.get(opened);
  const open = (itemId: string | "new" | null) => {
    setAdding(null);
    const item = itemId === null ? undefined : state.items.get(itemId);
    if (item?.kind === ItemKind.NOTE) openNote(item, state.spaces);
    else setOpened(itemId);
  };
  const tapDay = (at: Point) => {
    const tapped = tapOnCalendar(pageId, size, at);
    if (tapped === null) return;
    setOpened(null);
    setAdding(tapped);
  };
  const borrowed =
    page.kind === "week"
      ? weekStickers(page.monday, state.stickers.values(), state.items)
      : page.kind === "month" && wide
        ? monthStickers(page.month, state.stickers.values())
        : [];

  return (
    <PageBesideList
      kind="day"
      beside={false}
      title={<CalendarTitleRow view={view} today={today} onView={onView} />}
      list={
        <>
          <ConnectGooglePrompt />
          {openedItem?.kind === ItemKind.TASK ? (
            <TaskEditor
              key={openedItem.id}
              task={openedItem}
              done={doneTasks(state.items, state.completions.values()).has(openedItem.id)}
              state={state}
              sync={sync}
              onOpenTask={open}
              onClose={() => open(null)}
            />
          ) : adding ? (
            <AddToDay
              key={`${adding.date} ${adding.time}`}
              date={adding.date}
              time={adding.time}
              state={state}
              sync={sync}
              onClose={() => setAdding(null)}
            />
          ) : (
            <EventsPanel open={openedItem || opened === "new" ? opened : null} onOpen={open} />
          )}
        </>
      }
      spread={false}
      onSpread={() => {}}
    >
      <PageView
        page={page}
        ruling={layout?.ruling}
        onOpenItem={open}
        onTapPage={tapDay}
        borrowed={borrowed}
        around={layout ? <AroundCalendarPage layout={layout} /> : null}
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
    </PageBesideList>
  );
}

function CalendarTitleRow({
  view,
  today,
  before,
  onView,
}: {
  view: CalendarView;
  today: string;
  before?: ReactNode;
  onView: (view: CalendarView) => void;
}) {
  const { wide } = useLayout();
  const named = calendarTitle(view, today, wide);
  return (
    <TitleRow title={named.title} subtitle={named.subtitle} before={before}>
      {showsToday(view, today) ? null : (
        <Button title="Today" small onPress={() => onView({ ...view, date: today })} />
      )}
      <Arrows
        unit={view.span}
        tight={!wide}
        onStep={(steps) => onView(stepCalendar(view, steps))}
      />
      <SpanSwitch span={view.span} onPick={(span) => onView({ ...view, span })} />
    </TitleRow>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
