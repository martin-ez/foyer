import { type PageSize, tapOnCalendar, timeOfDay } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { CalendarState, type Space } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useEffect, useMemo, useState } from "react";
import type { StickingRules } from "../page/page-sticking";
import { dayStickChoices, type StickingOnDay } from "../page/sticking";
import type { HouseholdSync, SyncState } from "../sync/household-sync";
import { doneTasks } from "../tasks/task-lists";
import { timeFromDraft } from "./events";
import { keepLastSpace, readLastSpace } from "./last-space";

/** What a blank sticker on the day's page `pageId` offers, as tapping an empty spot of a day does:
 *  one of the member's open tasks without a date, or a new task or event, each on the day, at the
 *  time where the page was double tapped, or none in its head, where an event is all day. A new
 *  one goes in the space last picked from the Calendar, an event in one with a Google calendar. */
export function useDayStickingRules(
  pageId: string,
  page: PageSize,
  state: SyncState,
  sync: HouseholdSync,
): StickingRules {
  const last = useLastCalendarSpace();
  const { items, completions, spaces } = state;
  const on = useMemo<StickingOnDay>(() => {
    const done = doneTasks(items, completions.values());
    const undated = [...items.values()].filter(
      (item) => item.kind === ItemKind.TASK && item.date === "" && !done.has(item.id),
    );
    const withCalendar = spaces.filter(hasCalendar);
    return {
      undated,
      spaces,
      taskSpace: spaces.find(({ id }) => id === last) ?? spaces[0],
      eventSpace: withCalendar.find(({ id }) => id === last) ?? withCalendar[0],
    };
  }, [items, completions, spaces, last]);
  return useMemo(
    () => ({
      choices: (words, makeFirst) => dayStickChoices(words, on, makeFirst),
      stick: (choice, _at, tap) => {
        const tapped = tapOnCalendar(pageId, page, tap);
        if (!tapped) return "Stick it on the day's page.";
        const { date, time } = tapped;
        if (choice.kind === "item") {
          sync.setDate(choice.item.id, date, time);
          return null;
        }
        const space = choice.makes === "event" ? on.eventSpace : on.taskSpace;
        if (!space) return "Events go in spaces with a Google calendar.";
        const kind = choice.makes === "event" ? ItemKind.EVENT : ItemKind.TASK;
        const problem = sync.titleProblem(choice.title, kind);
        if (problem) return problem;
        void keepLastSpace("calendar", space.id);
        if (kind === ItemKind.TASK) {
          sync.addTask(space.id, choice.title, { date, time });
          return null;
        }
        const when =
          time === null
            ? ({ allDay: true, startsOn: date, endsOn: date } as const)
            : timeFromDraft({
                allDay: false,
                startsOn: date,
                endsOn: date,
                startTime: timeOfDay(time),
                endTime: timeOfDay(Math.min(time + 60, 23 * 60 + 59)),
              });
        if ("problem" in when) return when.problem;
        void keepLastSpace("event", space.id);
        sync.addEvent(space.id, { title: choice.title, description: "", time: when });
        return null;
      },
    }),
    [on, pageId, page, sync],
  );
}

function useLastCalendarSpace(): string | null {
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    readLastSpace("calendar").then((spaceId) => {
      if (current) setLast(spaceId);
    });
    return () => {
      current = false;
    };
  }, []);
  return last;
}

function hasCalendar(space: Space): boolean {
  return space.calendarState !== CalendarState.NONE;
}
