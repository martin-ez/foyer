import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  amountWords,
  dayOf,
  isSpaceColour,
  movedTo,
  shownIn,
  type WhenValue,
} from "@foyer/shared/documents";
import type { Item, Tick } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { oftenWords } from "../budget/budget-words";
import { factsOfKind } from "../budget/kinds";
import type { Hue } from "../design/colours";
import { type ItemIcon, itemIcons } from "../design/icons";
import type { Mark } from "../design/mark";
import type { Details } from "../frame/details";
import { isLate, repeatWords, whenWords } from "./date-words";
import type { Clock, HouseholdView } from "./view";

/** A list an item is in: Today, one that mixes spaces, or the page where it lives. */
export type List = "today" | "mixed" | "own";

/** What a list or a page shows of an item. */
export type ItemFacts = {
  id: string;
  name: string;
  hue: Hue;
  mark: Mark;
  task: boolean;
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

/** What a list or a page shows of an item, `since` it opened, in milliseconds since 1970: a task
 *  that repeats stays ticked there, on the day it was ticked for, until someone leaves. */
export function itemFacts(
  view: HouseholdView,
  item: Item,
  { clock, since, list = "own" }: { clock: Clock; since: number; list?: List },
): ItemFacts {
  const { tick, occurrence, when } = shownDate(view, item, clock, since);
  const rows = view.rowsIn(item.id);
  const hasTasks = rows.some((row) => row.is === "item" && row.item.task);
  const hasMore = rows.length > 0 || item.googleDescription !== "" || view.hasInk(item.id);
  return {
    id: item.id,
    name: item.title,
    hue: hueOf(view, item.spaceId),
    mark: markOf(item, when, clock),
    task: item.task,
    tickedBy: tick?.doneBy ?? null,
    occurrence,
    when,
    details: detailsOf(view, item, { when, clock, list, isTicked: tick !== null }),
    amount: amountOf(view, item),
    inside: hasTasks ? "tasks" : hasMore ? "something" : "nothing",
  };
}

/** The colour a space is known by. */
export function hueOf(view: HouseholdView, spaceId: string): Hue {
  const { kind, colour = "" } = view.item(spaceId)?.space ?? {};
  if (kind === SpaceKind.BUDGET) return "ochre";
  return isSpaceColour(colour) ? colour : "inbox";
}

/** The icon someone picked for an item, or null for none, or one this app doesn't know. */
export function iconOf({ icon }: Pick<Item, "icon">): ItemIcon | null {
  return icon in itemIcons ? (icon as ItemIcon) : null;
}

/** The name of a space, or of the Inbox or the Budget, whose names are the app's. */
export function spaceName(view: HouseholdView, spaceId: string): string {
  const { title = "", space } = view.item(spaceId) ?? {};
  if (space?.kind === SpaceKind.INBOX) return "Inbox";
  return space?.kind === SpaceKind.BUDGET ? "Budget" : title;
}

function shownDate(
  view: HouseholdView,
  item: Item,
  clock: Clock,
  since: number,
): { tick: Tick | null; occurrence: string; when: WhenValue | null } {
  const occurrence = view.occurrenceOf(item, clock);
  const ticks = item.task ? view.ticksOf(item.id) : [];
  const tick = ticks.find((each) => each.occurrence === occurrence) ?? null;
  const when = view.currentOf(item, clock)?.when ?? item.when ?? null;
  if (tick || item.repeat === "" || !item.when) return { tick, occurrence, when };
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

function markOf(item: Item, when: WhenValue | null, { timeZone }: Clock): Mark {
  if (item.task) return { kind: "ring" };
  if (item.budget) return { kind: "square", hue: factsOfKind(item.budget.kind).hue };
  const icon = iconOf(item);
  if (icon) return { kind: "icon", icon };
  if (!when) return { kind: "page" };
  return { kind: "day", day: Number(dayOf(shownIn(when, timeZone).starts).slice(8)) };
}

function detailsOf(
  view: HouseholdView,
  item: Item,
  {
    when,
    clock,
    list,
    isTicked,
  }: { when: WhenValue | null; clock: Clock; list: List; isTicked: boolean },
): Details {
  const late = when !== null && item.task && !isTicked && isLate(when, clock);
  const isToday = when && dayOf(shownIn(when, clock.timeZone).starts) === clock.today;
  const words = when ? whenWords(when, clock) : "";
  const time = isToday && list === "today" ? words.replace(/^Today(, )?/, "") : words;
  const often = item.budget ? oftenWords(item.repeat) : repeatWords(item.repeat);
  const says = [time, often].filter(Boolean).join(" · ");
  const space = { name: spaceName(view, item.spaceId), hue: hueOf(view, item.spaceId) };
  return {
    ...(says ? { when: says } : {}),
    ...(late ? { late } : {}),
    ...(list === "own" ? {} : { space }),
  };
}
