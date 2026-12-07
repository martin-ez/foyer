import { calendarLayout, tapOnCalendar } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useState } from "react";
import { Button } from "../design/buttons";
import { useLayout } from "../design/styles";
import { openNote } from "../notebook/open-note";
import { localToday } from "../page/calendar-date";
import { pageIdOf, sizeOf } from "../page/open-page";
import { BringListBack } from "../page/page-bar";
import { PageBesideList } from "../page/page-beside-list";
import { PageView } from "../page/page-view";
import type { Point } from "../page/sheet-camera";
import { useHousehold } from "../shell/household";
import { Arrows, TitleRow } from "../shell/title-row";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks } from "../tasks/task-lists";
import { AddToDay } from "./add-to-day";
import { AroundCalendarPage } from "./around-page";
import { CalendarLabels } from "./calendar-labels";
import { calendarTitle, showsToday } from "./calendar-title";
import { type CalendarView, calendarPage, stepCalendar } from "./calendar-view";
import { allDayOn, countOnDay, monthStickers, moreInHead, weekStickers } from "./day-stickers";
import { EventsPanel } from "./events-panel";
import { ConnectGooglePrompt } from "./google-calendar-views";
import { SpanSwitch } from "./span-switch";

/** The household's calendar, open on today's day page, whose stickers a week's page shows in its
 *  columns and a month's page in its squares. Tapping an empty day adds something there, and the
 *  upcoming events or a tapped sticker's item show above, or beside a day's page. */
export function CalendarScreen() {
  const { state, sync } = useHousehold();
  const [view, setView] = useState<CalendarView>(() => ({ span: "day", date: localToday() }));
  const [opened, setOpened] = useState<string | "new" | null>(null);
  const [adding, setAdding] = useState<{ date: string; time: number | null } | null>(null);
  const [spread, setSpread] = useState(false);
  const page = calendarPage(view);
  const pageId = pageIdOf(page);
  const size = sizeOf(page, state.pages);
  const layout = calendarLayout(pageId, size);
  const { wide } = useLayout();
  const today = localToday();
  const named = calendarTitle(view, today, wide);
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
      beside={view.span === "day"}
      title={
        <TitleRow
          title={named.title}
          subtitle={named.subtitle}
          before={
            wide && spread && view.span === "day" ? (
              <BringListBack kind="day" onPress={() => setSpread(false)} />
            ) : undefined
          }
        >
          {showsToday(view, today) ? null : (
            <Button title="Today" small onPress={() => setView({ ...view, date: today })} />
          )}
          <Arrows
            unit={view.span}
            tight={!wide}
            onStep={(steps) => setView(stepCalendar(view, steps))}
          />
          <SpanSwitch span={view.span} onPick={(span) => setView({ ...view, span })} />
        </TitleRow>
      }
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
              onShowOnPage={() => open(null)}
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
      page={size}
      spread={spread}
      onSpread={setSpread}
      onTurn={() => setView(stepCalendar(view, 1))}
    >
      <PageView
        page={page}
        ruling={layout?.ruling}
        onOpenItem={open}
        onTapPage={tapDay}
        borrowed={borrowed}
        around={layout ? <AroundCalendarPage layout={layout} today={today} /> : null}
      >
        {layout ? (
          <CalendarLabels
            layout={layout}
            today={today}
            countOn={(date) => countOnDay(date, state.items.values(), state.stickers.values())}
            allDayOn={(date) => allDayOn(date, state.stickers.values())}
            moreOn={(date) => moreInHead(date, state.stickers.values())}
            onOpenDay={(date) => setView({ span: "day", date })}
          />
        ) : null}
      </PageView>
    </PageBesideList>
  );
}
