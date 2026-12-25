import { addDays, dayOf, daysBetween, plainText, shownIn, type WhenValue } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { MemberView } from "../member-view";
import { titleOf, withTitles } from "./describing";

const mostLetters = 60;

/** What an item or a line goes by in a sentence, such as “Buy ribbon”, cut when it's long. */
export function nameOf(view: MemberView, thing: Item | Line): string {
  const words = "title" in thing ? titleOf(thing) : plainText(withTitles(view, thing.text));
  if (words === "" && "picture" in thing && thing.picture) return "a picture";
  return quoted(words || ("title" in thing ? "No name" : "a line without words"));
}

/** What the item or the line with an id goes by in a sentence. */
export function nameOfThing(view: MemberView, id: string): string {
  const thing = view.item(id) ?? view.line(id);
  return thing ? nameOf(view, thing) : "a line";
}

/** Words in quotes, cut when they're long. */
export function quoted(words: string): string {
  const letters = Array.from(words);
  if (letters.length <= mostLetters) return `“${words}”`;
  return `“${letters
    .slice(0, mostLetters - 1)
    .join("")
    .trimEnd()}…”`;
}

/** How many things of a kind there are, such as "1 task" or "6 tasks". */
export function counted(count: number, what: string): string {
  return `${count} ${what}${count === 1 ? "" : "s"}`;
}

/** The day something starts, in the middle of a sentence, such as "tomorrow", "Thursday" or
 *  "Sat 26 Dec". */
export function dayInWords(view: MemberView, when: WhenValue): string {
  const { today, timeZone } = view.clock;
  return dayWords(dayOf(shownIn(when, timeZone).starts), today);
}

/** A day in the middle of a sentence, as `dayInWords` says it. */
export function dayWords(day: string, today: string): string {
  if (day === today) return "today";
  if (day === addDays(today, 1)) return "tomorrow";
  const away = daysBetween(today, day);
  if (away > 1 && away < 7) return written(day, { weekday: "long" });
  const isFar = Math.abs(away) > 330;
  const parts = { weekday: "short", day: "numeric", month: "short" } as const;
  return written(day, { ...parts, ...(isFar ? { year: "numeric" } : {}) }).replace(",", "");
}

function written(day: string, how: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-GB", { ...how, timeZone: "UTC" }).format(
    new Date(`${day}T00:00Z`),
  );
}
