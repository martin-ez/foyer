import type { DatingJson } from "@foyer/shared/gen/foyer/api/v1/item_pb";
import type { Given, Option } from "./command.ts";
import { Failure } from "./failure.ts";

/** Where something goes: in a document, or beside a row of one. */
export const placeOptions: readonly Option[] = [
  {
    name: "in",
    value: "space or item",
    does: "What it goes in: a space's name or id, or an item's id. It goes at the end.",
  },
  { name: "before", value: "id", does: "The row it goes above, instead of at the end." },
  { name: "after", value: "id", does: "The row it goes below, instead of at the end." },
];

/** When something is, and how it repeats. */
export const dateOptions: readonly Option[] = [
  { name: "date", value: "day", does: "The day it's on, or starts, as in 2026-12-24." },
  {
    name: "time",
    value: "time",
    does: "The time it starts, as in 19:00. It lasts as long as before, or an hour.",
  },
  { name: "last-day", value: "day", does: "Its last day, when it lasts several." },
  {
    name: "end-time",
    value: "time",
    does: "The time it ends. One before the time it starts is on the next day.",
  },
  {
    name: "repeat",
    value: "rule",
    does: 'How it repeats, as an iCalendar rule, such as "FREQ=WEEKLY;BYDAY=TU".',
  },
  {
    name: "after-tick",
    does: "With --repeat, counts a task's next date from the day it's ticked.",
  },
];

/** The ids that a command was given, one or several. */
export function idsIn({ id }: Given): string[] {
  return String(id)
    .split(/\s+/)
    .filter((each) => each !== "");
}

/** The place that `placeOptions` say, for a call. */
export function placeIn(given: Given, path: string) {
  refuseBoth(given, "before", "after", path);
  const { in: inside, before, after } = given;
  return {
    ...(typeof inside === "string" ? { in: inside } : {}),
    ...(typeof before === "string" ? { before } : {}),
    ...(typeof after === "string" ? { after } : {}),
  };
}

/** The dates that `dateOptions` say, and the ones to take away, for a call. */
export function datingIn(given: Given): { dating?: DatingJson } {
  const text = (name: string) => (typeof given[name] === "string" ? given[name] : undefined);
  const asked = {
    ...{ date: text("date"), time: text("time") },
    ...{ lastDay: text("last-day"), endTime: text("end-time") },
    ...{ repeat: text("repeat"), afterTick: given["after-tick"] },
    ...{ noDate: given["no-date"], noTime: given["no-time"], noRepeat: given["no-repeat"] },
  };
  const said = Object.entries(asked).filter(([, value]) => value !== undefined);
  return said.length > 0 ? { dating: Object.fromEntries(said) as DatingJson } : {};
}

/** Refuses two options that say opposite things. */
export function refuseBoth(given: Given, one: string, other: string, path: string): void {
  if (given[one] === undefined || given[other] === undefined) return;
  throw mistyped(`--${one} and --${other} can't go together.`, path);
}

/** What two options that say opposite things say together: true, false or, without either, nothing. */
export function eitherOf(given: Given, yes: string, no: string, path: string): boolean | undefined {
  refuseBoth(given, yes, no, path);
  if (given[yes] !== undefined) return true;
  return given[no] === undefined ? undefined : false;
}

/** The text that a command was given by a name, or nothing. */
export function textIn(given: Given, name: string): string | undefined {
  const value = given[name];
  return typeof value === "string" ? value : undefined;
}

/** Leaves out what isn't said, so that a call has only what is. */
export function said<Asked extends object>(
  asked: Asked,
): { [Name in keyof Asked]?: Exclude<Asked[Name], undefined> } {
  const known = Object.entries(asked).filter(([, value]) => value !== undefined);
  return Object.fromEntries(known) as ReturnType<typeof said<Asked>>;
}

/** A failure that says how a command was mistyped, and leads to its help. */
export function mistyped(message: string, path: string): Failure {
  return new Failure("mistyped", message, `foyer ${path} --help`);
}

/** The most that a list returns, from `--limit`, or 0 when it isn't given. */
export function limitIn({ limit }: Given, most: number, path: string): number {
  if (limit === undefined) return 0;
  const number = Number(limit);
  if (Number.isInteger(number) && number > 0) return number;
  throw mistyped(`--limit is a number from 1 to ${most}, and "${limit}" isn't.`, path);
}
