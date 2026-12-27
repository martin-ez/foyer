import {
  addDays,
  type ChangeValue,
  change,
  changeTick,
  formatRepeat,
  itemMark,
  lasting,
  newId,
  positionAtEnd,
  repeatOn,
  startingAt,
  type TextRun,
  usualLength,
  type WhenValue,
  writeText,
} from "@foyer/shared";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import type { Clock } from "../household/view";
import { madeUpBudget } from "./budget";
import { madeUpHabits } from "./habits";
import { contents, done, type Item, items, type Line, onCalendar, spaces, today } from "./pages";

/** The changes that add the made-up spaces, pages, plan and habits to a household, as groups to
 *  make one after another. The pages' days are as far from today as on the pages they're from. */
export function madeUpChanges(
  {
    inboxId,
    budgetId,
    habitsId = null,
  }: { inboxId: string; budgetId: string | null; habitsId?: string | null },
  clock: Clock,
): ChangeValue[][] {
  const ids = new Map([...spaces, ...items].map(({ id }) => [id, newId()]));
  ids.set("inbox", inboxId);
  const idOf = (name: string) => ids.get(name) ?? "";
  const byId = new Map(items.map((item) => [item.id, item]));

  const pageOf = (page: string): ChangeValue[] => {
    let position: string | null = null;
    return (contents[page] ?? []).flatMap((line) => {
      position = positionAtEnd(position ? [position] : []);
      const place = { parentId: idOf(page), position };
      if (line.kind !== "item") return [lineOf(line, place, idOf)];
      const item = byId.get(line.id);
      return item ? [itemOf(item, idOf(item.id), place, clock), ...pageOf(item.id)] : [];
    });
  };
  const spacesMade = spaces.map(({ id, name, hue, icon, mine }) => [
    change({ case: "spaceCreate", value: { spaceId: idOf(id), name, colour: hue } }),
    change({ case: "itemSetIcon", value: { itemId: idOf(id), icon } }),
    ...(mine
      ? []
      : [change({ case: "spaceSetShared", value: { spaceId: idOf(id), shared: true } })]),
  ]);
  const ticks = done.map((id) =>
    changeTick(idOf(id), byId.get(id)?.repeats ? clock.today : "", true, clock.today),
  );
  return [
    ...spacesMade.flat().map((made) => [made]),
    ...[...spaces.map(({ id }) => id), "inbox"].map(pageOf),
    onCalendar.map((item) => {
      const place = { parentId: idOf(item.in), position: "" };
      return itemOf(item, newId(), place, clock);
    }),
    ...ticks.map((tick) => [tick]),
    ...(budgetId === null ? [] : [madeUpBudget(budgetId, clock.today)]),
    ...(habitsId === null ? [] : madeUpHabits(habitsId, clock.today)),
  ];
}

type Place = { parentId: string; position: string };

function itemOf(item: Item, itemId: string, place: Place, clock: Clock): ChangeValue {
  const { name, task = false, icon = "", repeats } = item;
  const when = whenOf(item, clock);
  return change({
    case: "itemCreate",
    value: {
      ...place,
      itemId,
      title: name,
      task,
      icon,
      ...(when ? { when } : {}),
      ...(when && repeats
        ? {
            repeat: formatRepeat(repeatOn(repeats, when.starts.slice(0, 10))),
            repeatFrom: RepeatFrom.SCHEDULE,
          }
        : {}),
    },
  });
}

function whenOf(
  { day, time, lasts = usualLength, lastDay, ends }: Item,
  { today: now }: Clock,
): WhenValue | null {
  if (day === undefined) return null;
  const when = { starts: addDays(now, day - today), ends: "", timeZone: "" };
  if (lastDay !== undefined) {
    const last = addDays(now, lastDay - today);
    if (!time || !ends) return { ...when, ends: last };
    return { ...startingAt(when, time), ends: `${last}T${ends}` };
  }
  return time ? lasting(startingAt(when, time), lasts) : when;
}

const kinds = {
  text: LineKind.TEXT,
  heading: LineKind.HEADING,
  smallHeading: LineKind.SMALL_HEADING,
  bullet: LineKind.BULLET,
  number: LineKind.NUMBER,
};

function lineOf(line: Line, place: Place, idOf: IdOf): ChangeValue {
  const [kind, runs] =
    "id" in line
      ? [LineKind.TEXT, [linkTo(idOf(line.id))]]
      : [kinds[line.kind], runsOf(line.words, idOf)];
  return change({
    case: "lineCreate",
    value: { ...place, lineId: newId(), kind, text: writeText(runs) },
  });
}

type IdOf = (name: string) => string;

function runsOf(words: string, idOf: IdOf): TextRun[] {
  return words
    .split(/(\[.+?\]\(.+?\))/)
    .filter(Boolean)
    .map((part) => {
      const id = part.match(/^\[.+\]\((.+)\)$/)?.[1];
      return id ? linkTo(idOf(id)) : { text: part, bold: false, italic: false, marks: [] };
    });
}

function linkTo(itemId: string): TextRun {
  return { text: "", bold: false, italic: false, marks: [itemMark(itemId)] };
}
