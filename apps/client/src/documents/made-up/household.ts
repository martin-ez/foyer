import { useSyncExternalStore } from "react";
import type { Pen } from "../design/colours";
import type { Mark } from "../design/marks";
import { connection } from "../frame/app-state";
import type { Details } from "../frame/item-row";
import type { Library, PageFacts } from "../frame/library";
import { Store, useStore } from "../frame/store";
import type { Step, Trail } from "../frame/trail";
import {
  contents,
  doneAlready,
  type Item,
  inbox,
  items,
  onToday,
  openedLately,
  type Space,
  spaces,
  today,
} from "./pages";

const places: Record<string, PageFacts> = {
  today: { name: "Today", hue: "today", seed: "today", kind: "place" },
  calendar: { name: "Calendar", hue: "calendar", seed: "cal", kind: "place" },
  inbox: { name: inbox.name, hue: inbox.hue, seed: "inbox", kind: "place" },
  ...Object.fromEntries(
    spaces.map(({ id, name, hue }) => [id, { name, hue, seed: id, kind: "place" as const }]),
  ),
};

const itemsById = new Map(items.map((item) => [item.id, item]));
const livesOn = new Map(
  Object.entries(contents).flatMap(([page, lines]) =>
    lines.flatMap((line) => (line.kind === "item" ? [[line.id, page] as const] : [])),
  ),
);

/** Whether the household has nothing yet, as one that's just starting. */
export const startsEmpty = new Store(false);

const tickedBy = new Store<Record<string, Pen>>(doneAlready);

/** The item `id`, or null for a place. */
export function itemOf(id: string): Item | null {
  return itemsById.get(id) ?? null;
}

/** The space `item` is in, or the Inbox. */
export function spaceOf(item: Item): Space {
  return spaces.find(({ id }) => id === item.in) ?? inbox;
}

/** The mark in front of `item`. */
export function markOf({ task, icon, day }: Item): Mark {
  if (task) return { kind: "ring" };
  if (icon) return { kind: "icon", icon };
  return day ? { kind: "day", day } : { kind: "page" };
}

/** Who ticked the item `id`, or undefined while it's open. */
export function useTickedBy(id: string): Pen | undefined {
  return useSyncExternalStore(tickedBy.follow, () => tickedBy.get()[id]);
}

/** Ticks the item `id` as the person using Foyer, or unticks it. */
export function tick(id: string) {
  const { [id]: pen, ...rest } = tickedBy.get();
  tickedBy.set(pen ? rest : { ...rest, [id]: "blue" });
  connection.changed();
}

/** What a row says under the name of `item`: on Today, in a list that mixes spaces, or on the page
 *  where it lives. */
export function detailsOf(item: Item, list: "today" | "mixed" | "own"): Details {
  const { day, time, repeats } = item;
  const late = day !== undefined && day < today && item.task === true;
  const when = [day !== undefined && (list !== "today" || late) && dayWords(day), time].filter(
    Boolean,
  );
  const words = [when.join(", "), list === "today" ? repeats : ""].filter(Boolean).join(" · ");
  const { name, hue } = spaceOf(item);
  return {
    ...(words ? { when: words } : {}),
    ...(late && !tickedBy.get()[item.id] ? { late } : {}),
    ...(list === "own" ? {} : { space: { name, hue } }),
  };
}

/** A day of December 2026 in words, such as "Today" or "Sat 26 Dec". */
export function dayWords(day: number): string {
  if (day === today) return "Today";
  if (day === today + 1) return "Tomorrow";
  const date = new Date(Date.UTC(2026, 11, day));
  const weekday = date.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  return `${weekday} ${day} Dec`;
}

function wayTo(id: string): Trail | null {
  if (places[id]) return [{ id, way: "place" }];
  if (!itemsById.has(id)) return null;
  const steps: Step[] = [];
  let at = id;
  while (!places[at]) {
    const page = livesOn.get(at);
    if (!page || steps.some((step) => step.id === at)) return null;
    steps.unshift({ id: at, way: "row" });
    at = page;
  }
  return [{ id: at, way: "place" }, ...steps];
}

function factsOf(id: string): PageFacts | null {
  const item = itemOf(id);
  if (!item) return places[id] ?? null;
  return { name: item.name || "No name", hue: spaceOf(item).hue, seed: item.id, kind: "item" };
}

function search(words: string): string[] {
  const asked = words.toLowerCase();
  const pages = [...spaces, ...items].filter(({ name }) => name.toLowerCase().includes(asked));
  return pages.map(({ id }) => id);
}

function left(ids: string[]): number {
  return ids.filter((id) => itemOf(id)?.task && !tickedBy.get()[id]).length;
}

/** Everything the frame needs to know of the made-up pages. */
export const household: Omit<Library, "Page" | "Found"> = {
  factsOf,
  wayTo,
  search,
  opened: () => openedLately,
  useMenu: () => {
    useSyncExternalStore(tickedBy.follow, tickedBy.get);
    if (useStore(startsEmpty)) {
      return { leftToday: 0, inInbox: 0, spaces: spaces.filter(({ id }) => id === "budget") };
    }
    const inInbox = items.filter((item) => item.in === "inbox").map(({ id }) => id);
    return { leftToday: left(onToday), inInbox: left(inInbox), spaces };
  },
};
