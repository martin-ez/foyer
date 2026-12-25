import { type ChangeValue, change } from "./actions";
import { moveBack } from "./budget-actions";
import { changeTick } from "./dating";
import type { DebtStatement } from "./gen/foyer/documents/v1/budget_pb";
import type { Item, Occurrence, When } from "./gen/foyer/documents/v1/item_pb";
import { type Line, LineKind } from "./gen/foyer/documents/v1/line_pb";
import { newId } from "./id";
import { currentOccurrence, repeatsFromTick, repeatsOn } from "./series";
import { idsChangedBy } from "./sync";
import { textOf } from "./text";

/** What a person can see of the household's items, lines, occurrences and Debts' statements, by their
 *  ids. */
export type Things = {
  item: ReadonlyMap<string, Item>;
  line: ReadonlyMap<string, Line>;
  occurrence: ReadonlyMap<string, Occurrence>;
  debtStatement: ReadonlyMap<string, DebtStatement>;
};

/** How to take back something a person did. */
export type Undoing = {
  /** The changes that take it back, and nothing anyone else did. */
  changes: ChangeValue[];
  /** Whether what they changed is still as they left it, so taking it back undoes nobody else's
   *  change. `idNow` gives the id a Debt's statement has now, if it was brought back since. */
  isAsLeft: (now: Things, idNow?: (id: string) => string) => boolean;
  /** The new ids of the Debts' statements it brings back, by the ids they had, since a deleted id
   *  can't be used again. */
  newIds: ReadonlyMap<string, string>;
};

/** How to take back `changes` that a person made `today`, from what there was before and after them.
 *  It leaves out what isn't about an item or a line, such as how the pages are painted, so there may
 *  be nothing to take back. */
export function takesBack(
  before: Things,
  after: Things,
  changes: readonly ChangeValue[],
  today: string,
): Undoing {
  const ids = [...new Set(changes.flatMap(idsChangedBy))];
  const thingIn = (things: Things, id: string) => things.item.get(id) ?? things.line.get(id);
  const [brought, turned, made]: [ChangeValue[], ChangeValue[], ChangeValue[]] = [[], [], []];
  const left: ((now: Things, idNow: (id: string) => string) => boolean)[] = [];
  for (const id of ids) {
    const [was, is] = [thingIn(before, id), thingIn(after, id)];
    if (was && !is) brought.push(change({ case: "restore", value: { id } }));
    if (!was && is) {
      if (!ids.includes(is.parentId) || thingIn(before, is.parentId)) {
        made.push(change({ case: "delete", value: { id } }));
      }
      left.push((now) => wordsOf(thingIn(now, id)) === wordsOf(is));
    }
    if (!was || !is) continue;
    const isTicked = ticksIt(changes, id);
    const values = differences(was, is, isTicked);
    turned.push(...values.flatMap(({ back }) => back));
    if (!isTicked && datesOf(was) !== datesOf(is)) {
      left.push((now) => showsDatesMovedSince(was, after, now));
    }
    left.push((now) => {
      const current = thingIn(now, id);
      return values.every(({ read }) => current && read(current) === read(is));
    });
  }
  const ticks = changes.flatMap((each) => {
    if (each.case !== "itemTick" && each.case !== "itemUntick") return [];
    const { itemId, occurrence } = each.value;
    return [changeTick(itemId, occurrence, each.case === "itemUntick", today)];
  });
  const occurrences = changes.flatMap((each) => {
    const isOwnItem = each.case === "itemCreate" && each.value.seriesId !== "";
    if (each.case !== "occurrenceSet" && !isOwnItem) return [];
    const { occurrence } = each.value;
    const itemId = isOwnItem ? each.value.seriesId : each.value.itemId;
    const dateIn = (things: Things) =>
      occurrencesOf(things, itemId).find((row) => row.occurrence === occurrence);
    left.push((now) => changeOf(dateIn(now)) === changeOf(dateIn(after)));
    const { when, skipped = false } = dateIn(before) ?? {};
    const value = { itemId, occurrence, skipped, ...(when ? { when } : {}) };
    return [change({ case: "occurrenceSet", value })];
  });
  const newIds = new Map<string, string>();
  const statements = changes.flatMap((each) => {
    if (each.case === "debtSetStatement") {
      const { statementId } = each.value;
      left.push((now, idNow) => now.debtStatement.has(idNow(statementId)));
      return [change({ case: "debtDeleteStatement", value: { statementId } })];
    }
    if (each.case !== "debtDeleteStatement") return [];
    const deleted = before.debtStatement.get(each.value.statementId);
    if (!deleted) return [];
    const { id, itemId, on, balance, rate } = deleted;
    const statementId = newId();
    newIds.set(id, statementId);
    const value = {
      statementId,
      itemId,
      on,
      balance,
      ...(rate === undefined ? {} : { rate }),
    };
    return [change({ case: "debtSetStatement", value })];
  });
  return {
    changes: [...brought, ...made.reverse(), ...turned, ...occurrences, ...ticks, ...statements],
    isAsLeft: (now, idNow = (id) => id) => left.every((isLeft) => isLeft(now, idNow)),
    newIds,
  };
}

type Thing = Item | Line;

type Difference = { back: ChangeValue[]; read: (thing: Thing) => string };

function differences(was: Thing, is: Thing, isTicked: boolean): Difference[] {
  const { id } = was;
  const found: Difference[] = [];
  const add = (read: Difference["read"], ...back: ChangeValue[]) => {
    if (read(was) !== read(is)) found.push({ back, read });
  };
  if (!isItem(was)) add(factsOf, ...backToText(was, is));
  else if (!isItem(is)) {
    const { title, task } = was;
    add(factsOf, change({ case: "lineTurnIntoItem", value: { lineId: id, title, task } }));
  } else {
    const { title, task, when, repeat, repeatFrom, icon, budget } = was;
    add(wordsOf, change({ case: "itemSetTitle", value: { itemId: id, title } }));
    if (budget) {
      const { amount } = budget;
      add(amountOf, change({ case: "budgetSetAmount", value: { itemId: id, amount } }));
    }
    if (is.budget && kindOf(was) !== kindOf(is)) {
      add(kindAndPlaceOf, ...moveBack(was, is.budget.kind));
      return found;
    }
    add(isTask, change({ case: "itemSetTask", value: { itemId: id, task } }));
    if (!isTicked) {
      const setsWhen = change({
        case: "itemSetWhen",
        value: { itemId: id, ...(when && { when }) },
      });
      const setsRepeat = change({
        case: "itemSetRepeat",
        value: { itemId: id, repeat, repeatFrom },
      });
      const setsBoth = repeat ? [setsWhen, setsRepeat] : [setsRepeat, setsWhen];
      add(datesOf, ...(repeatOf(was) === repeatOf(is) ? [setsWhen] : setsBoth));
    }
    add(iconOf, change({ case: "itemSetIcon", value: { itemId: id, icon } }));
    if (was.space) {
      const { colour, shared, showDone, archived } = was.space;
      add(colourOf, change({ case: "spaceSetColour", value: { spaceId: id, colour } }));
      add(isShared, change({ case: "spaceSetShared", value: { spaceId: id, shared } }));
      add(showsDone, change({ case: "spaceSetShowDone", value: { spaceId: id, showDone } }));
      add(isArchived, change({ case: "spaceSetArchived", value: { spaceId: id, archived } }));
    }
  }
  const { parentId, position } = was;
  add(placeOf, change({ case: "move", value: { id, parentId, position } }));
  return found;
}

function backToText(was: Line, is: Thing): ChangeValue[] {
  const { id: lineId, text, kind } = was;
  const setsText = change({ case: "lineSetText", value: { lineId, text } });
  const setsKind = change({ case: "lineSetKind", value: { lineId, kind } });
  if (!isItem(is)) {
    return [...(is.text === text ? [] : [setsText]), ...(is.kind === kind ? [] : [setsKind])];
  }
  const { task, when, repeat, icon, title } = is;
  return [
    ...(repeat ? [change({ case: "itemSetRepeat", value: { itemId: lineId } })] : []),
    ...(task ? [change({ case: "itemSetTask", value: { itemId: lineId, task: false } })] : []),
    ...(when ? [change({ case: "itemSetWhen", value: { itemId: lineId } })] : []),
    ...(icon ? [change({ case: "itemSetIcon", value: { itemId: lineId, icon: "" } })] : []),
    change({ case: "itemTurnIntoText", value: { itemId: lineId } }),
    ...(textOf(title) === text ? [] : [setsText]),
    ...(kind === LineKind.TEXT ? [] : [setsKind]),
  ];
}

function ticksIt(changes: readonly ChangeValue[], id: string): boolean {
  return changes.some(
    (each) => (each.case === "itemTick" || each.case === "itemUntick") && each.value.itemId === id,
  );
}

function occurrencesOf(things: Things, itemId: string): Occurrence[] {
  return [...things.occurrence.values()].filter((row) => row.itemId === itemId);
}

function showsDatesMovedSince(was: Thing, after: Things, now: Things): boolean {
  const known = new Map(occurrencesOf(after, was.id).map((row) => [row.occurrence, changeOf(row)]));
  const changed = occurrencesOf(now, was.id);
  const moved = changed.filter((row) => row.when && known.get(row.occurrence) !== changeOf(row));
  return moved.every(({ occurrence }) => {
    if (!isItem(was)) return false;
    if (!repeatsFromTick(was)) return repeatsOn(was, occurrence);
    return currentOccurrence(was, { changed }, occurrence, "UTC")?.occurrence === occurrence;
  });
}

const isItem = (thing: Thing): thing is Item => "title" in thing;
const factsOf = (thing: Thing) =>
  isItem(thing)
    ? JSON.stringify([wordsOf, isTask, datesOf, iconOf].map((read) => read(thing)))
    : `${thing.kind} ${JSON.stringify(thing.text)}`;
const wordsOf = (thing?: Thing) => (!thing ? "" : isItem(thing) ? thing.title : thing.text);
const placeOf = ({ parentId, position }: Thing) => `${parentId} ${position}`;
const isTask = (thing: Thing) => String(isItem(thing) && thing.task);
const iconOf = (thing: Thing) => (isItem(thing) ? thing.icon : "");
const colourOf = (thing: Thing) => (isItem(thing) ? (thing.space?.colour ?? "") : "");
const isShared = (thing: Thing) => String(isItem(thing) && thing.space?.shared);
const showsDone = (thing: Thing) => String(isItem(thing) && thing.space?.showDone);
const isArchived = (thing: Thing) => String(isItem(thing) && thing.space?.archived);
const amountOf = (thing: Thing) => String(isItem(thing) && thing.budget?.amount);
const kindOf = (thing: Thing) => String(isItem(thing) && thing.budget?.kind);
const kindAndPlaceOf = (thing: Thing) =>
  [kindOf, isTask, datesOf, placeOf].map((read) => read(thing)).join(" ");
const timesOf = (when?: When) => (when ? `${when.starts} ${when.ends} ${when.timeZone}` : "");
const whenOf = (thing: Thing) => timesOf(isItem(thing) ? thing.when : undefined);
const changeOf = (row?: Occurrence) => `${timesOf(row?.when)} ${row?.skipped ?? false}`;
const repeatOf = (thing: Thing) => (isItem(thing) ? `${thing.repeat} ${thing.repeatFrom}` : "");
const datesOf = (thing: Thing) => `${whenOf(thing)} ${repeatOf(thing)}`;
