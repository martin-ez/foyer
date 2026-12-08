import { calendarLayout, tapOnCalendar } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useState } from "react";
import { openNote } from "../notebook/open-note";
import { pageIdOf, sizeOf } from "../page/open-page";
import { PageBesideList } from "../page/page-beside-list";
import { PageView } from "../page/page-view";
import type { Point } from "../page/sheet-camera";
import { useHousehold } from "../shell/household";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks } from "../tasks/task-lists";
import { AddToDay } from "./add-to-day";
import { AroundCalendarPage } from "./around-page";
import { CalendarLabels } from "./calendar-labels";
import { CalendarTitleRow } from "./calendar-title-row";
import { type CalendarView, calendarPage } from "./calendar-view";
import { allDayOn, countOnDay, moreInHead, weekStickers } from "./day-stickers";
import { EventsPanel } from "./events-panel";
import { ConnectGooglePrompt } from "./google-calendar-views";

/** The Calendar on a week: its page under the upcoming events, where tapping a day's number opens
 *  the day, and tapping in a day's column adds to it there. */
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
  const [opened, setOpened] = useState<string | "new" | null>(null);
  const [adding, setAdding] = useState<{ date: string; time: number | null } | null>(null);
  const page = calendarPage(view);
  const pageId = pageIdOf(page);
  const size = sizeOf(page, state.pages);
  const layout = calendarLayout(pageId, size);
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
    page.kind === "week" ? weekStickers(page.monday, state.stickers.values(), state.items) : [];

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
