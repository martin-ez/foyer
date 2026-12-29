import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  amountWords,
  budgetColour,
  canBeTicked,
  type DatedItem,
  dayOf,
  isIsoDate,
  isSpaceColour,
  movedTo,
  oftenWords,
  overAt,
  shownIn,
  timeOf,
  type WhenValue,
} from "@foyer/shared";
import type { Item, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { factsOfKind } from "../budget/kinds";
import type { Hue } from "../design/colours";
import { type ItemIcon, itemIcons } from "../design/item-icons";
import type { Mark } from "../design/mark";
import type { Details } from "../frame/details";
import { dayOfWords, isLate, timeWords, whenWords } from "./date-words";
import { repeatWords } from "./repeat-words";
import type { Clock, HouseholdView } from "./view";

/** A list an item is in: one that mixes spaces, or the page where it lives. */
export type List = "mixed" | "own";

/** What a list or a page shows of an item. */
export type ItemFacts = {
  id: string;
  name: string;
  hue: Hue;
  mark: Mark;
  /** Whether it can be ticked where it's shown, as a task can. A habit can on its days. */
  task: boolean;
  habit: boolean;
  /** The member who ticked it, or null while it's open. */
  tickedBy: string | null;
  /** The occurrence it shows, which a tick is for. */
  occurrence: string;
  /** When that is, or null without a date. */
  when: WhenValue | null;
  details: Details;
  /** What a budget item comes to each time, in words, or empty for anything else. */
  amount: string;
  /** Whether anything is on its page, and whether that's tasks. */
  inside: "nothing" | "something" | "tasks";
};

/** What a list shows of one of an item's dates, with what tells it from the item's others there,
 *  whether it's a later one than the item is on now, and the moment it's over. */
export type DatedFacts = ItemFacts & {
  place: string;
  parentId: string;
  isToCome: boolean;
  overAt: string | null;
};

/** What a list or a page shows of an item, `since` it opened, in milliseconds since 1970: a task
 *  that repeats stays ticked there, on the day it was ticked for, until someone leaves. */
export function itemFacts(
  view: HouseholdView,
  item: Item,
  { clock, since, list = "own" }: { clock: Clock; since: number; list?: List },
): ItemFacts {
  const { tick, occurrence, when } = shownDate(view, item, clock, since);
  return {
    ...unchangingFacts(view, item),
    task: takesTick(item, list),
    mark: markOf(item, when, clock, list),
    tickedBy: tick?.doneBy ?? null,
    occurrence,
    when,
    details: detailsOf(view, item, {
      when: when ? whenWords(when, clock) : "",
      late: when !== null && isLateTask(item, when, tick, clock),
      list,
      today: clock.today,
    }),
  };
}

/** What a list of a day shows of something that's on it: its time, or which of its days it is. What
 *  was for an earlier day says which. */
export function datedFacts(
  view: HouseholdView,
  date: DatedItem,
  { clock, day }: { clock: Clock; day: string },
): DatedFacts {
  const { item, occurrence, when, shown, first, last, ticksFor, tick, isToCome } = date;
  const words =
    last < day
      ? whenWords(when, clock)
      : first !== last
        ? dayOfWords(when, day, clock)
        : timeWords(timeOf(shown.starts));
  return {
    ...unchangingFacts(view, item),
    place: placeOf(item.id, occurrence),
    parentId: item.parentId,
    isToCome,
    overAt: whenOver(date),
    task: takesTick(item, "mixed"),
    mark: markOf(item, when, clock, "mixed"),
    tickedBy: tick?.doneBy ?? null,
    occurrence: ticksFor,
    when,
    details: detailsOf(view, item, {
      when: words,
      late: isLateTask(item, when, tick, clock),
      list: "mixed",
      today: clock.today,
    }),
  };
}

/** What the page of a space shows of the next thing coming up in it, which has a row of its own
 *  there too. */
export function comingFacts(view: HouseholdView, date: DatedItem, clock: Clock): DatedFacts {
  const { item, when, first } = date;
  return {
    ...datedFacts(view, date, { clock, day: first }),
    place: `${item.id} coming up`,
    details: detailsOf(view, item, {
      when: whenWords(when, clock),
      late: false,
      list: "own",
      today: clock.today,
    }),
  };
}

/** The moment one date of an item is over, as the clock here shows it, or null for what takes ticks,
 *  which is only done once it's ticked. */
export function whenOver({ item, shown }: Pick<DatedItem, "item" | "shown">): string | null {
  return canBeTicked(item) ? null : overAt(shown);
}

/** What tells one date of an item from its others in a list. */
export function placeOf(itemId: string, occurrence: string): string {
  return occurrence === "" ? itemId : `${itemId} ${occurrence}`;
}

/** Which date of an item its place in a list tells, or empty when that's not one of its dates. */
export function occurrenceAt(itemId: string, place: string): string {
  const occurrence = place.slice(itemId.length + 1);
  return isIsoDate(occurrence) && place === placeOf(itemId, occurrence) ? occurrence : "";
}

function unchangingFacts(view: HouseholdView, item: Item) {
  const rows = view.rowsIn(item.id);
  const hasTasks = rows.some((row) => row.is === "item" && row.item.task);
  const hasMore = rows.length > 0 || item.googleDescription !== "";
  const inside: ItemFacts["inside"] = hasTasks ? "tasks" : hasMore ? "something" : "nothing";
  return {
    id: item.id,
    name: item.title,
    hue: hueOfItem(view, item),
    habit: item.habit !== undefined,
    amount: amountOf(view, item),
    inside,
  };
}

/** The colour an item is known by: the one of the space it's in, or for a habit, its own. */
export function hueOfItem(view: HouseholdView, { spaceId, habit }: Item): Hue {
  if (habit) return isSpaceColour(habit.colour) ? habit.colour : "habits";
  return hueOf(view, spaceId);
}

/** The colour a space is known by. */
export function hueOf(view: HouseholdView, spaceId: string): Hue {
  const { kind, colour = "" } = view.item(spaceId)?.space ?? {};
  if (kind === SpaceKind.BUDGET) return budgetColour;
  if (kind === SpaceKind.HABITS) return "habits";
  return isSpaceColour(colour) ? colour : "inbox";
}

/** The icon someone picked for an item or a space, or null for none, or one this app doesn't know. */
export function iconOf({ icon }: Pick<Item, "icon">): ItemIcon | null {
  return Object.hasOwn(itemIcons, icon) ? (icon as ItemIcon) : null;
}

/** The icon someone picked for a space, or null for one that shows its tab. */
export function iconOfSpace(view: HouseholdView, spaceId: string): ItemIcon | null {
  const space = view.item(spaceId);
  return space ? iconOf(space) : null;
}

/** What a link to an item or a space says. A device can't tell one that was deleted from one its
 *  member can't see, so the words are true of both. */
export function linkedName(view: HouseholdView, itemId: string): string {
  const item = view.item(itemId);
  if (!item) return "Private or deleted";
  return item.space ? spaceName(view, itemId) : item.title || "No name";
}

/** What a space without a name goes by. */
export const nameless = "New space";

/** The name of a space, or of the Inbox, the Budget or Habits, whose names are the app's. */
export function spaceName(view: HouseholdView, spaceId: string): string {
  const { title = "", space } = view.item(spaceId) ?? {};
  if (space?.kind === SpaceKind.INBOX) return "Inbox";
  if (space?.kind === SpaceKind.BUDGET) return "Budget";
  if (space?.kind === SpaceKind.HABITS) return "Habits";
  return space && title === "" ? nameless : title;
}

function shownDate(
  view: HouseholdView,
  item: Item,
  clock: Clock,
  since: number,
): { tick: Tick | null; occurrence: string; when: WhenValue | null } {
  const occurrence = view.occurrenceOf(item, clock);
  const ticks = canBeTicked(item) ? view.ticksOf(item.id) : [];
  const tick = ticks.find((each) => each.occurrence === occurrence) ?? null;
  const when = view.currentOf(item, clock)?.when ?? item.when ?? null;
  if (tick || item.repeat === "" || !item.when || item.habit) return { tick, occurrence, when };
  const lately = ticks
    .filter(({ doneAt }) => doneAt && timestampMs(doneAt) >= since)
    .reduce<Tick | null>((last, each) => {
      return last && last.occurrence > each.occurrence ? last : each;
    }, null);
  if (!lately) return { tick, occurrence, when };
  const then = movedTo(item.when, lately.occurrence);
  return { tick: lately, occurrence: lately.occurrence, when: then };
}

function amountOf({ rows }: HouseholdView, { budget }: Item): string {
  const { amount = 0n } = budget ?? {};
  return amount === 0n ? "" : amountWords(amount, rows.household?.currency ?? "");
}

function takesTick(item: Item, list: List): boolean {
  return item.task || (item.habit !== undefined && list === "mixed");
}

function markOf(item: Item, when: WhenValue | null, { timeZone }: Clock, list: List): Mark {
  if (takesTick(item, list)) return { kind: "ring" };
  if (item.budget) return { kind: "square", hue: factsOfKind(item.budget.kind).hue };
  const icon = iconOf(item);
  if (icon) return { kind: "icon", icon };
  if (item.habit) return { kind: "habit" };
  if (!when) return { kind: "page" };
  return { kind: "day", day: Number(dayOf(shownIn(when, timeZone).starts).slice(8)) };
}

function isLateTask(item: Item, when: WhenValue, tick: Tick | null, clock: Clock): boolean {
  return item.task && tick === null && isLate(when, clock);
}

function detailsOf(
  view: HouseholdView,
  item: Item,
  { when, late, list, today }: { when: string; late: boolean; list: List; today: string },
): Details {
  const often = item.budget ? oftenWords(item.repeat) : repeatWords(item, today);
  const space = { name: spaceName(view, item.spaceId), hue: hueOfItem(view, item) };
  return {
    ...(when ? { when } : {}),
    ...(often ? { often } : {}),
    ...(late ? { late } : {}),
    ...(list === "own" ? {} : { space }),
  };
}
