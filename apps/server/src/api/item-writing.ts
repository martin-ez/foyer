import { Code } from "@connectrpc/connect";
import {
  addRows,
  type ChangeValue,
  canBeTicked,
  change,
  changeIcon,
  changeLaterOnes,
  changeRepeat,
  changesOneDate,
  changeTick,
  changeWhen,
  type DocumentRow,
  dayOf,
  makeTask,
  moveAll,
  moveRows,
  moveRowsToEnd,
  onceRepeating,
  ownItem,
  putOnPage,
  shownIn,
  stopTask,
  textOf,
  timesAllDates,
  titleProblem,
  type WhenValue,
} from "@foyer/shared";
import type {
  ItemService,
  ItemServiceAddRequest,
  ItemServiceSetRequest,
} from "@foyer/shared/gen/foyer/api/v1/item_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Doing } from "../connection-actions";
import type { MemberView } from "../member-view";
import { actionIdOf, describeAction } from "./action-answers";
import { type Answers, CallRefusal } from "./answering";
import { asksForDates, checkDating, dateOn, repeatingAsked, whenAsked } from "./asked-dates";
import { checkIcon } from "./asked-looks";
import { idsAsked, placeFor, placeName } from "./asked-place";
import { describeItem, describeRow, titleOf } from "./describing";
import { itemWith, refusePuzzle } from "./finding";
import { counted, dayInWords, nameOf, quoted } from "./naming";

type Writing = Omit<Answers<typeof ItemService>, "search" | "get">;

/** How the household answers the calls of `ItemService` that change something. */
export const itemWriting: Writing = {
  add(asked, { actions }) {
    const title = titleAsked(asked.title);
    checkIcon(asked.icon);
    checkDating(asked.dating);
    const { action, about, view } = actions.do(actionIdOf(asked.actionId), (doing) => {
      const place = placeFor(doing.view, asked);
      const values = valuesOf(doing.view, asked);
      const isRow = !asked.page || !values.when || asked.beside.case !== undefined;
      const kind = asked.page ? "page" : "task";
      const { ids, changes } = addRows(
        place.document,
        [{ kind, text: textOf(title) }],
        place.after,
      );
      const makes = (each: ChangeValue): ChangeValue[] => {
        if (each.case !== "itemCreate") return isRow ? [each] : [];
        const { itemId, parentId, position, title, task } = each.value;
        const value = { itemId, parentId, title, task, position: isRow ? position : "", ...values };
        return [change({ case: "itemCreate", value })];
      };
      doing.make(changes.flatMap(makes));
      return { what: `Added ${quoted(title)} to ${placeName(place)}`, about: ids };
    });
    const [item] = itemsIn(view, about);
    return { ...describeAction(action), ...(item ? { item: describeItem(view, item) } : {}) };
  },

  set(asked, { actions }) {
    const ids = idsAsked(asked.ids, "items");
    checkSet(asked, ids);
    const { action, about, view } = actions.do(actionIdOf(asked.actionId), (doing) => {
      const before = ids.map((id) => changeable(doing.view, id));
      const datesBefore = before.map((item) => doing.view.currentOf(item)?.when ?? null);
      const about = ids.map((id) => setItem(doing, id, asked));
      return { what: whatWasSet(doing.view, asked, before, datesBefore), about };
    });
    return { ...describeAction(action), rows: rowsIn(view, about) };
  },

  skip({ actionId, ids: asked, only }, { actions }) {
    const ids = idsAsked(asked, "items");
    const { action, about, view } = actions.do(actionIdOf(actionId), (doing) => {
      const items = ids.map((id) => changeable(doing.view, id));
      const whens = items.map((item) => {
        const { occurrence, when } = dateOn(doing.view, item, only);
        const value = { itemId: item.id, occurrence, skipped: true };
        doing.make([change({ case: "occurrenceSet", value })]);
        return when;
      });
      const day = whens[0] ? dayInWords(doing.view, whens[0]) : only;
      return { what: `Skipped ${named(doing.view, items)} ${onDay(day)}`, about: ids };
    });
    return { ...describeAction(action), items: described(view, about) };
  },

  tick({ actionId, ids: asked, only }, { actions }) {
    const ids = idsAsked(asked, "items");
    const { action, about, view } = actions.do(actionIdOf(actionId), (doing) => {
      const items = ids.map((id) => tickable(doing.view, id));
      for (const item of items) {
        const { view } = doing;
        const occurrence = occurrenceFor(view, item, only);
        if (view.ticksOf(item.id).some((tick) => tick.occurrence === occurrence)) continue;
        doing.make([changeTick(item.id, occurrence, true, view.clock.today)]);
      }
      const what = `Ticked ${named(doing.view, items)}${forDay(doing.view, items, only)}`;
      return { what, about: ids };
    });
    return { ...describeAction(action), items: described(view, about) };
  },

  untick({ actionId, ids: asked, only }, { actions }) {
    const ids = idsAsked(asked, "items");
    const { action, about, view } = actions.do(actionIdOf(actionId), (doing) => {
      const items = ids.map((id) => tickable(doing.view, id));
      for (const item of items) {
        const occurrence = occurrenceTicked(doing.view, item, only);
        if (occurrence === null) continue;
        doing.make([changeTick(item.id, occurrence, false, doing.view.clock.today)]);
      }
      const what = `Unticked ${named(doing.view, items)}${forDay(doing.view, items, only)}`;
      return { what, about: ids };
    });
    return { ...describeAction(action), items: described(view, about) };
  },

  move(asked, { actions }) {
    const ids = idsAsked(asked.ids, "items");
    if (asked.in.trim() === "" && asked.beside.case === undefined) {
      throw new CallRefusal(Code.InvalidArgument, "Say where to move it.");
    }
    const { action, about, view } = actions.do(actionIdOf(asked.actionId), (doing) => {
      const items = ids.map((id) => changeable(doing.view, id));
      const place = placeFor(doing.view, asked, ids);
      const { document, parent, after } = place;
      const isOffTheRows = ({ position, task, when }: Item) =>
        asked.beside.case === undefined && position === "" && !task && when !== undefined;
      const rows = items.filter((item) => !isOffTheRows(item)).map(({ id }) => id);
      doing.make([
        ...items
          .filter((item) => isOffTheRows(item) && item.parentId !== parent.id)
          .map(({ id }) =>
            change({ case: "move", value: { id, parentId: parent.id, position: "" } }),
          ),
        ...(after === undefined ? moveRowsToEnd(document, rows) : moveRows(document, rows, after)),
      ]);
      const stayed = items.every(({ parentId }) => parentId === parent.id);
      const what = `Moved ${named(doing.view, items)} ${stayed ? "in" : "to"} ${placeName(place)}`;
      return { what, about: ids };
    });
    return { ...describeAction(action), items: described(view, about) };
  },

  delete({ actionId, ids: asked }, { actions }) {
    const ids = idsAsked(asked, "items");
    const { action } = actions.do(actionIdOf(actionId), (doing) => {
      const { view } = doing;
      const items = ids.map((id) => changeable(view, id));
      const habit = items.find((item) => item.habit);
      if (habit) {
        throw new CallRefusal(
          Code.FailedPrecondition,
          `${nameOf(view, habit)} is a habit, which is deleted apart from other items, as its days can stay.`,
        );
      }
      const outermost = items.filter(
        (item) => !view.wayTo(item).some(({ id }) => ids.includes(id)),
      );
      const what = `Deleted ${named(view, items)}`;
      doing.make(outermost.map(({ id }) => change({ case: "delete", value: { id } })));
      return { what, about: [] };
    });
    return describeAction(action);
  },
};

/** A title as a call gives it, trimmed. Refused when an item can't have it. */
export function titleAsked(asked: string): string {
  const title = asked.trim();
  const problem =
    title === ""
      ? "It needs a title."
      : /[\n\r]/.test(title)
        ? "A title is one line. Write the rest in lines inside it."
        : titleProblem(title);
  if (problem) throw new CallRefusal(Code.InvalidArgument, problem);
  return title;
}

function valuesOf(view: MemberView, { page, icon, dating }: ItemServiceAddRequest) {
  if (!dating) return { icon };
  const when = whenAsked(view, dating, null) ?? undefined;
  const repeating = repeatingAsked(dating);
  if (!repeating) return { icon, ...(when ? { when } : {}) };
  if (page) refuseAfterTick(repeating.fromTick);
  const { today } = view.clock;
  const once = { task: !page, when, repeat: "", repeatFrom: RepeatFrom.UNSPECIFIED };
  return { icon, ...onceRepeating(once, repeating, null, today) };
}

function checkSet(asked: ItemServiceSetRequest, ids: readonly string[]): void {
  const { title, was, task, icon, dating, dates } = asked;
  checkDating(dating);
  if (icon !== undefined) checkIcon(icon);
  const setsMore = title !== undefined || task !== undefined || icon !== undefined;
  if (!setsMore && !asksForDates(dating)) {
    throw new CallRefusal(Code.InvalidArgument, "Say what to change.");
  }
  if (title !== undefined) {
    if (ids.length > 1) {
      throw new CallRefusal(Code.InvalidArgument, "Only one item at a time can get a title.");
    }
    if (was === undefined) {
      throw new CallRefusal(Code.InvalidArgument, "Say the title it had when you read it too.");
    }
    titleAsked(title);
  }
  if (dates.case === undefined || !dating) return;
  if (dating.noDate) {
    const instead = dates.case === "only" ? "Skip it instead." : "Give it a last date instead.";
    throw new CallRefusal(Code.InvalidArgument, `A single date can't lose its day. ${instead}`);
  }
  if (dates.case === "only" && (dating.repeat !== "" || dating.noRepeat)) {
    throw new CallRefusal(
      Code.InvalidArgument,
      "How it repeats is the same for all its dates, or from one on, not for only one.",
    );
  }
}

function setItem(doing: Doing, itemId: string, asked: ItemServiceSetRequest): string {
  const { title, task, icon, dating, dates } = asked;
  const itemNow = (id: string) => changeable(doing.view, id);
  const found = itemNow(itemId);
  let id = itemId;
  let when = undefined as WhenValue | null | undefined;
  let hasDates = false;
  if (dates.case !== undefined) {
    const { view } = doing;
    const date = dateOn(view, found, dates.value);
    const changed = view.historyOf(found.id).changed ?? [];
    const rows = view.rowsIn(found.parentId);
    when = dating && whenAsked(view, dating, date.when);
    const setsMore = title !== undefined || task !== undefined || icon !== undefined;
    if (found.habit && (setsMore || dates.case === "from")) {
      throw new CallRefusal(
        Code.FailedPrecondition,
        `${nameOf(view, found)} is a habit, so one of its dates can only be moved or skipped. Change it whole.`,
      );
    }
    if (dates.case === "from") {
      const later = changeLaterOnes(found, changed, date.occurrence, when ?? date.when, rows);
      doing.make(later.changes);
      id = later.id;
    } else if (setsMore) {
      if (!changesOneDate(found)) {
        throw new CallRefusal(
          Code.FailedPrecondition,
          `${nameOf(view, found)} is counted from the day it's ticked, so change it whole.`,
        );
      }
      const own = ownItem(found, changed, date.occurrence, rows);
      doing.make(own.changes);
      id = own.id;
      if (when) doing.make(changeWhen(rowOf(itemNow(id)), when, null));
    } else if (when) {
      if (timesAllDates(found, when)) {
        throw new CallRefusal(
          Code.FailedPrecondition,
          `${nameOf(view, found)} has no time on its other dates, so give them all the same one.`,
        );
      }
      doing.make(changeWhen(rowOf(found), when, date));
    }
    hasDates = true;
  }
  if (title !== undefined) setTitle(doing, id, titleAsked(title), asked.was ?? "", titleOf(found));
  if (task === true) {
    const item = itemNow(id);
    const { view } = doing;
    const { today, timeZone } = view.clock;
    if (!item.task) {
      const page = { id: item.parentId, rows: view.rowsIn(item.parentId) };
      const changed = view.historyOf(id).changed ?? [];
      doing.make([...makeTask(item, changed, today, timeZone), ...putOnPage(item, page)]);
    }
  }
  if (icon !== undefined && itemNow(id).icon !== icon) doing.make([changeIcon(id, icon)]);
  if (dating) setDates(doing, id, dating, hasDates);
  if (task === false && itemNow(id).task) {
    const { view } = doing;
    const item = itemNow(id);
    const holds = {
      rows: view.holdsMore(item),
      ticks: view.ticksOf(id).length > 0,
      links: view.mentionsOf(id).length > 0,
    };
    doing.make(stopTask(item, holds));
  }
  return id;
}

function setTitle(doing: Doing, itemId: string, title: string, was: string, is: string): void {
  if (is === title) return;
  doing.make([change({ case: "itemSetTitle", value: { itemId, title } })]);
  if (is !== was.trim()) {
    throw new CallRefusal(
      Code.FailedPrecondition,
      `Its title has changed since you read it. Now it's “${is}”.`,
    );
  }
}

function setDates(
  doing: Doing,
  id: string,
  dating: NonNullable<ItemServiceSetRequest["dating"]>,
  onlyRepeats: boolean,
): void {
  const repeating = repeatingAsked(dating);
  const { today } = doing.view.clock;
  const setRepeat = () => {
    if (repeating === undefined) return;
    const item = changeable(doing.view, id);
    if (repeating && !item.task) refuseAfterTick(repeating.fromTick);
    doing.make(changeRepeat(rowOf(item), repeating, doing.view.currentOf(item), today));
  };
  if (repeating === null) setRepeat();
  if (!onlyRepeats) {
    const { view } = doing;
    const item = changeable(view, id);
    const current = view.currentOf(item);
    const was = current?.when ?? item.when ?? null;
    const when = whenAsked(view, dating, was);
    if (when !== undefined && !(when && was && isSame(when, was))) {
      const movesAll = when !== null && current !== null && item.repeat !== "";
      const changed = view.historyOf(id).changed ?? [];
      doing.make(
        movesAll
          ? moveAll(item, changed, current.occurrence, when)
          : changeWhen(rowOf(item), when, current),
      );
    }
  }
  if (repeating) setRepeat();
}

function whatWasSet(
  view: MemberView,
  { title, task, icon, dating, dates }: ItemServiceSetRequest,
  before: readonly Item[],
  datesBefore: readonly (WhenValue | null)[],
): string {
  const name = named(view, before);
  const day = dates.case && shownDay(view, dates.value);
  const which =
    dates.case === "only" ? ` ${onDay(day ?? "")}` : dates.case ? ` from ${day} on` : "";
  const datesAsked = asksForDates(dating);
  const sets = [title !== undefined, task !== undefined, icon !== undefined, datesAsked];
  if (sets.filter(Boolean).length > 1 || !(title !== undefined || task !== undefined || dating)) {
    return `Changed ${name}${which}`;
  }
  if (title !== undefined) return `Renamed ${name}${which} to ${quoted(title.trim())}`;
  if (task !== undefined) return `Made ${name}${which} ${taskWords(task, before.length)}`;
  if (dating?.noDate) return `Took the date off ${name}`;
  if (dating && dating.date !== "" && dating.repeat === "") {
    const to = shownDay(view, dating.date);
    return datesBefore.every((when) => when === null)
      ? `Dated ${name} ${onDay(to)}`
      : `Moved ${name}${dates.case === undefined ? "" : which} to ${to}`;
  }
  return `Changed ${name}${which}`;
}

function forDay(view: MemberView, items: readonly Item[], day: string): string {
  const isForToday = day === "" || day === view.clock.today;
  return isForToday || !items.every(({ habit }) => habit) ? "" : ` for ${shownDay(view, day)}`;
}

function taskWords(task: boolean, count: number): string {
  if (task) return count === 1 ? "a task" : "tasks";
  return count === 1 ? "something other than a task" : "something other than tasks";
}

function shownDay(view: MemberView, day: string): string {
  return dayInWords(view, { starts: day, ends: "", timeZone: "" });
}

function onDay(words: string): string {
  return words === "today" || words === "tomorrow" ? words : `on ${words}`;
}

function changeable(view: MemberView, id: string): Item {
  const item = itemWith(view, id);
  if (item.space) {
    throw new CallRefusal(
      Code.FailedPrecondition,
      `${nameOf(view, item)} is a space, not something in one.`,
    );
  }
  refusePuzzle(item);
  if (!item.budget) return item;
  throw new CallRefusal(
    Code.FailedPrecondition,
    `${nameOf(view, item)} is part of the Budget, and changes only there. Here, a bill can be ticked.`,
  );
}

function tickable(view: MemberView, id: string): Item {
  const item = itemWith(view, id);
  refusePuzzle(item);
  if (canBeTicked(item)) return item;
  throw new CallRefusal(
    Code.FailedPrecondition,
    item.budget
      ? `${nameOf(view, item)} isn't paid by hand, so there's nothing to tick.`
      : `${nameOf(view, item)} isn't a task, so it can't be ticked.`,
  );
}

function occurrenceFor(view: MemberView, item: Item, day: string): string {
  if (item.habit) return day || view.clock.today;
  if (day === "") return view.occurrenceOf(item);
  const outwards = [item, ...view.wayTo(item).reverse()].filter(({ space }) => !space);
  const series = outwards.find(({ repeat }) => repeat !== "") ?? item;
  return dateOn(view, series, day).occurrence;
}

function occurrenceTicked(view: MemberView, item: Item, day: string): string | null {
  const ticked = view.ticksOf(item.id).map(({ occurrence }) => occurrence);
  if (item.habit) return ticked.find((each) => each === (day || view.clock.today)) ?? null;
  if (day === "") return view.tickNow(item)?.occurrence ?? ticked.sort().at(-1) ?? null;
  if (ticked.includes(day)) return day;
  const { timeZone } = view.clock;
  const moved = view.changedDatesOf(item.id).find(({ when, occurrence }) => {
    if (!when || !ticked.includes(occurrence)) return false;
    return dayOf(shownIn(when, timeZone).starts) === day;
  });
  return moved?.occurrence ?? null;
}

function refuseAfterTick(fromTick: boolean): void {
  if (!fromTick) return;
  throw new CallRefusal(
    Code.FailedPrecondition,
    "Only a task can be counted from the day it's ticked.",
  );
}

function named(view: MemberView, items: readonly Item[]): string {
  const [only] = items;
  if (items.length === 1 && only) return nameOf(view, only);
  return counted(items.length, items.every(({ task }) => task) ? "task" : "item");
}

function rowOf(item: Item): DocumentRow {
  return { is: "item", id: item.id, position: item.position, item };
}

function itemsIn(view: MemberView, ids: readonly string[]): Item[] {
  return ids.flatMap((id) => view.item(id) ?? []);
}

function described(view: MemberView, ids: readonly string[]) {
  return itemsIn(view, ids).map((item) => describeItem(view, item));
}

/** The items and lines with these ids, in order, as rows of a document. */
export function rowsIn(view: MemberView, ids: readonly string[]) {
  return ids.flatMap((id) => {
    const item = view.item(id);
    if (item) return [describeRow(view, rowOf(item))];
    const line = view.line(id);
    return line ? [describeRow(view, { is: "line", id, position: line.position, line })] : [];
  });
}

function isSame(one: WhenValue, other: WhenValue): boolean {
  return one.starts === other.starts && one.ends === other.ends && one.timeZone === other.timeZone;
}
