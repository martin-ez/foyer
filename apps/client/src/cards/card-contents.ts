import { firstDayOfWeek } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { Completion } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { timeOf } from "../calendar/events";
import { notesInOrder, titleOf } from "../notebook/notes";
import { addDays, daysIn, describeMonth, localToday, monthOf } from "../page/calendar-date";
import { whoSees } from "../spaces/who-sees";
import { doneTasks, spaceTree } from "../tasks/task-lists";

/** A place in Foyer that has a card: the Calendar, the member's Inbox, the household's Budget
 *  space, or another space. */
export type Place =
  | { kind: "calendar" }
  | { kind: "inbox" }
  | { kind: "budget" }
  | { kind: "space"; spaceId: string };

/** An item a card lists: a task, beside its box, or a note. */
export type CardItem = { id: string; title: string; kind: "task" | "note" };

/** A day on the Calendar's card. */
export type CardDay = {
  date: string;
  inMonth: boolean;
  today: boolean;
  past: boolean;
  events: boolean;
};

/** What a card shows. */
export type CardContents =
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
  | { kind: "budget"; space: Space; seenBy: Member[] }
  | { kind: "space"; space: Space; seenBy: Member[]; open: number; notes: number };

/** What the cards are worked out from: the signed-in member and what the device knows of their
 *  household. */
export type CardSource = {
  memberId: string;
  members: readonly Member[];
  spaces: readonly Space[];
  /** The household's Budget space, once it has arrived. */
  budget?: Space | null;
  items: ReadonlyMap<string, Item>;
  completions: ReadonlyMap<string, Completion>;
};

/** What the card of `place` shows on `today`, from the spaces that aren't archived, or null for a
 *  space the member doesn't see or that's archived, and for the Budget space until it arrives. */
export function cardContents(
  place: Place,
  source: CardSource,
  today = localToday(),
): CardContents | null {
  const listed = new Set(source.spaces.map(({ id }) => id));
  const items = [...source.items.values()].filter(({ spaceId }) => listed.has(spaceId));
  const done = doneTasks(source.items, source.completions.values());
  switch (place.kind) {
    case "calendar":
      return calendarMonth(items, today);
    case "inbox": {
      const inbox = source.spaces.find(
        ({ kind, ownerId }) => kind === SpaceKind.INBOX && ownerId === source.memberId,
      );
      const waiting = inbox ? waitingIn(inbox.id, items, done) : [];
      return {
        kind: "inbox",
        memberId: source.memberId,
        waiting: waiting.length,
        items: waiting,
      };
    }
    case "budget": {
      const space = source.budget;
      return space ? { kind: "budget", space, seenBy: whoSees(space, source.members) } : null;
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

/** What screen readers say for a card, such as "Calendar, December 2026" or "Home, 7 open, 9
 *  notes". */
export function cardLabel(contents: CardContents, locale?: string): string {
  switch (contents.kind) {
    case "calendar":
      return `Calendar, ${describeMonth(contents.month, locale)}`;
    case "inbox":
      return `Inbox, ${contents.waiting} to sort`;
    case "budget":
      return "Budget, shared";
    case "space":
      return `${contents.space.name}, ${contents.open} open, ${count(contents.notes, "note", "notes")}`;
  }
}

function calendarMonth(items: readonly Item[], today: string): CardContents {
  const month = monthOf(today);
  return { kind: "calendar", month, days: monthDays(month, items, today) };
}

/** The days a wall calendar shows for `month`, from the Monday on or before its 1st to the Sunday
 *  on or after its last day, each with whether it's in the month, today or gone by, and has events
 *  among `items`. */
export function monthDays(month: string, items: readonly Item[], today: string): CardDay[] {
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
      past: day < today,
      events: spans.some(({ from, to }) => from <= day && day <= to),
    });
  }
  return days;
}

function lastMoment({ startsAt, endsAt }: { startsAt: number; endsAt: number }): number {
  return endsAt > startsAt ? endsAt - 1 : endsAt;
}

function waitingIn(spaceId: string, items: readonly Item[], done: ReadonlySet<string>): CardItem[] {
  const tasks = spaceTree(spaceId, items).flatMap(({ item, depth }) =>
    depth === 0 && item.kind === ItemKind.TASK && !done.has(item.id) ? [item] : [],
  );
  const notes = notesInOrder(items).filter(
    (note) => note.spaceId === spaceId && note.parentId === "",
  );
  return [...tasks, ...notes].map(asCardItem);
}

function asCardItem(item: Item): CardItem {
  return { id: item.id, title: titleOf(item), kind: item.kind === ItemKind.NOTE ? "note" : "task" };
}

function count(value: number, one: string, many: string): string {
  return `${value} ${value === 1 ? one : many}`;
}
