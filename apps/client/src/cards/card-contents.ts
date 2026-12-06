import { firstDayOfWeek } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Sticker } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import type { Completion } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { timeOf, todayEvents } from "../calendar/events";
import { notesInOrder } from "../notebook/notes";
import { addDays, daysIn, describeMonth, localToday, monthOf } from "../page/calendar-date";
import { whoSees } from "../spaces/who-sees";
import { doneTasks, spaceTree, todayList } from "../tasks/task-lists";

/** A place in Foyer that has a card: Today, the Calendar, the member's Inbox, or a space. */
export type Place =
  | { kind: "today" }
  | { kind: "calendar" }
  | { kind: "inbox" }
  | { kind: "space"; spaceId: string };

/** An item a card lists: a task, beside its box, or a note. */
export type CardItem = { id: string; title: string; kind: "task" | "note" };

/** The event Today's card shows: when it starts, or null for one that lasts all day. */
export type CardEvent = { title: string; startsAt: number | null };

/** A day on the Calendar's card. */
export type CardDay = { date: string; inMonth: boolean; today: boolean; events: boolean };

/** What a card shows. */
export type CardContents =
  | {
      kind: "today";
      date: string;
      /** Of today's events, the one with times on now that started last, or else the next to
       *  start; and, when no event with times is left, the first that lasts all day. */
      event: CardEvent | null;
      tasks: CardItem[];
      taskCount: number;
    }
  | {
      kind: "calendar";
      month: string;
      /** From the Monday on or before the month's 1st to the Sunday on or after its last day. */
      days: CardDay[];
    }
  | {
      kind: "inbox";
      memberId: string;
      waiting: number;
      /** The open tasks at the Inbox's top, in list order, then the notes at its top, in the
       *  order they were made. */
      items: CardItem[];
    }
  | { kind: "space"; space: Space; seenBy: Member[]; open: number; notes: number };

/** What the cards are worked out from: the signed-in member and what the device knows of their
 *  household. */
export type CardSource = {
  memberId: string;
  members: readonly Member[];
  spaces: readonly Space[];
  items: ReadonlyMap<string, Item>;
  stickers: ReadonlyMap<string, Sticker>;
  completions: ReadonlyMap<string, Completion>;
};

/** What the card of `place` shows at `now`, from the spaces that aren't archived, or null for a
 *  space the member doesn't see or that's archived. */
export function cardContents(
  place: Place,
  source: CardSource,
  now = new Date(),
): CardContents | null {
  const listed = new Set(source.spaces.map(({ id }) => id));
  const items = [...source.items.values()].filter(({ spaceId }) => listed.has(spaceId));
  const done = doneTasks(source.items, source.completions.values());
  switch (place.kind) {
    case "today": {
      const today = localToday(now);
      const tasks = todayList(today, source.spaces, items, source.stickers.values(), done);
      return {
        kind: "today",
        date: today,
        event: eventThatMattersNow(items, now),
        tasks: tasks.map(asCardItem),
        taskCount: tasks.length,
      };
    }
    case "calendar":
      return calendarMonth(items, now);
    case "inbox": {
      const inbox = source.spaces.find(
        ({ kind, ownerId }) => kind === SpaceKind.INBOX && ownerId === source.memberId,
      );
      const waiting = inbox ? waitingIn(inbox.id, items, source.stickers, done) : [];
      return {
        kind: "inbox",
        memberId: source.memberId,
        waiting: waiting.length,
        items: waiting,
      };
    }
    case "space": {
      const space = source.spaces.find(({ id }) => id === place.spaceId);
      if (!space || space.kind === SpaceKind.INBOX) return null;
      const inSpace = items.filter(({ spaceId }) => spaceId === space.id);
      return {
        kind: "space",
        space,
        seenBy: whoSees(space, source.members),
        open: inSpace.filter(({ id, kind }) => kind === ItemKind.TASK && !done.has(id)).length,
        notes: inSpace.filter(({ kind }) => kind === ItemKind.NOTE).length,
      };
    }
  }
}

/** What screen readers say for a card, such as "Today: Dentist at 16:30, 4 tasks" or "Home, 7
 *  open, 9 notes". */
export function cardLabel(contents: CardContents, locale?: string): string {
  switch (contents.kind) {
    case "today": {
      const tasks = count(contents.taskCount, "task", "tasks");
      if (!contents.event) return `Today: ${tasks}`;
      const when =
        contents.event.startsAt === null
          ? "all day"
          : `at ${clockTime(contents.event.startsAt, locale)}`;
      return `Today: ${contents.event.title} ${when}, ${tasks}`;
    }
    case "calendar":
      return `Calendar, ${describeMonth(contents.month, locale)}`;
    case "inbox":
      return `Inbox, ${contents.waiting} to sort`;
    case "space":
      return `${contents.space.name}, ${contents.open} open, ${count(contents.notes, "note", "notes")}`;
  }
}

/** A moment's time of day by the device's clock, such as "16:30" or "4:30 PM". */
export function clockTime(at: number, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(at);
}

function eventThatMattersNow(items: readonly Item[], now: Date): CardEvent | null {
  const at = now.getTime();
  const today = todayEvents(items, now).flatMap((item) => {
    const time = timeOf(item);
    return time ? [{ item, time }] : [];
  });
  const timed = today.flatMap(({ item, time }) =>
    time.allDay ? [] : [{ title: item.title, startsAt: time.startsAt, endsAt: time.endsAt }],
  );
  const on = timed.filter(({ startsAt, endsAt }) => startsAt <= at && at < endsAt).at(-1);
  const next = timed.find(({ startsAt }) => startsAt > at);
  const chosen = on ?? next;
  if (chosen) return { title: chosen.title, startsAt: chosen.startsAt };
  const allDay = today.find(({ time }) => time.allDay);
  return allDay ? { title: allDay.item.title, startsAt: null } : null;
}

function calendarMonth(items: readonly Item[], now: Date): CardContents {
  const today = localToday(now);
  const month = monthOf(today);
  const first = firstDayOfWeek(`${month}-01`);
  const last = addDays(firstDayOfWeek(`${month}-${daysIn(month)}`), 6);
  const spans = items.flatMap((item) => {
    const time = timeOf(item);
    if (!time) return [];
    return time.allDay
      ? [{ from: time.startsOn, to: time.endsOn }]
      : [{ from: localToday(new Date(time.startsAt)), to: localToday(new Date(lastMoment(time))) }];
  });
  const days: CardDay[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) {
    days.push({
      date: day,
      inMonth: monthOf(day) === month,
      today: day === today,
      events: spans.some(({ from, to }) => from <= day && day <= to),
    });
  }
  return { kind: "calendar", month, days };
}

function lastMoment({ startsAt, endsAt }: { startsAt: number; endsAt: number }): number {
  return endsAt > startsAt ? endsAt - 1 : endsAt;
}

function waitingIn(
  spaceId: string,
  items: readonly Item[],
  stickers: ReadonlyMap<string, Sticker>,
  done: ReadonlySet<string>,
): CardItem[] {
  const tasks = spaceTree(spaceId, items, stickers.values()).flatMap(({ item, depth }) =>
    depth === 0 && item.kind === ItemKind.TASK && !done.has(item.id) ? [item] : [],
  );
  const notes = notesInOrder(items).filter(
    (note) => note.spaceId === spaceId && note.parentId === "",
  );
  return [...tasks, ...notes].map(asCardItem);
}

function asCardItem(item: Item): CardItem {
  return { id: item.id, title: item.title, kind: item.kind === ItemKind.NOTE ? "note" : "task" };
}

function count(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}`;
}
