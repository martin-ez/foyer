import {
  type ChangeValue,
  changesOneDate,
  changeWhen,
  type DatedItem,
  type DocumentRow,
  datesBetween,
  dayOf,
  documentRows,
  isHeading,
  lastDayOf,
  lengthOf,
  moveDate,
  moveRows,
  moveRowsToEnd,
  movesAlong,
  moveToSpace,
  type OccurrenceValue,
  onToday,
  putInside,
  putOn,
  skipDate,
  startingOn,
  stepRows,
  takeOut,
  timesAllDates,
  usualLength,
  shownIn as whenShownIn,
} from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { type DayPlace, type HeldRow, rowOver, whenHeldOn } from "../calendar/held-on-days";
import { isNamedOver } from "../calendar/named-on-days";
import { messages, named } from "../frame/messages";
import { deletesOf, saysOfDays } from "../habits/deleting-habits";
import { clock } from "../household/clock";
import { movedWords } from "../household/date-words";
import type { Household } from "../household/household";
import { hueOfItem, placeOf, spaceName } from "../household/item-facts";
import { type HeldDate, isSameWhen, moveOnCalendar } from "../household/moving";
import { skipOne } from "../household/skipping";
import type { HouseholdView } from "../household/view";
import type { MovedRows, Paper } from "./paper";
import type { Done } from "./undo";
import { type NameOf, piecesOf, shownIn } from "./words";

/** Where rows land: in a document, after another row of it, or at its start for null. */
export type Landing = { parentId: string; after: string | null };

/** What makes changes as one thing someone did, and takes it back. */
export type Doing = {
  make(...changes: ChangeValue[]): Done | null;
  takeBack(done: Done): void;
};

/** Moves and deletes rows of the pages, one or several, with everything inside them. A message says so,
 *  with an Undo, when rows leave the page or others see them from then on, or no longer. Otherwise
 *  only screen readers do. Each gives false when it changed nothing. */
export class Moves {
  readonly #household: Household;
  readonly #doing: Doing;
  readonly #nameOf: NameOf;

  constructor(household: Household, doing: Doing, nameOf: NameOf) {
    this.#household = household;
    this.#doing = doing;
    this.#nameOf = nameOf;
  }

  /** Puts rows where someone dropped them on a page, `from` that one or another. An item they land
   *  inside unfolds. */
  land(paper: Paper, ids: readonly string[], { parentId, after }: Landing, from = paper): boolean {
    const rows = this.#outermost(ids);
    if (paper.rules) return this.#doMoved(paper, paper.rules.land(this.#view, rows, after));
    const isInside = parentId !== paper.id;
    const isElsewhere = (isInside || from !== paper) && this.#row(rows[0])?.parentId !== parentId;
    const { words, changesWhoSees } = isElsewhere ? this.#nowIn(rows, parentId) : justMoved;
    const said = `${this.#namesOf(rows)} ${words}`;
    const shown = { id: parentId, rows: paper.rowsIn(this.#view, parentId) };
    if (moveRows(shown, rows, after).length === 0) return false;
    if (isInside) this.#showInside(paper, parentId, rows);
    const document = { id: parentId, rows: this.#view.rowsIn(parentId) };
    const changes = moveRows(document, this.#withLeftOut(from, rows), after);
    const isInSight = () => !changesWhoSees && this.#isOn(paper, rows);
    return this.#do(changes, said, { isInSight });
  }

  /** Whether rows can go to the page of an item or a space: never inside themselves, and nothing
   *  leaves the Budget or goes in it or in Habits. */
  canPutAtEnd(ids: readonly string[], id: string): boolean {
    const isClosed = this.#household.isInBudget(id) || id === this.#view.habits?.id;
    if (!this.#view.item(id) || isClosed || !this.canSend(ids)) return false;
    for (let up = this.#row(id); up; up = this.#row(up.parentId)) {
      if (ids.includes(up.id)) return false;
    }
    return true;
  }

  /** Puts rows of the page `from` at the end of the page of an item or a space. */
  putAtEnd(from: Paper, ids: readonly string[], id: string): boolean {
    if (this.#view.item(id)?.space) return this.send(ids, id, { from });
    const rows = this.#outermost(ids);
    const isElsewhere = this.#row(rows[0])?.parentId !== id;
    const { words } = isElsewhere ? this.#nowIn(rows, id) : justMoved;
    const document = { id, rows: this.#view.rowsIn(id) };
    const changes = moveRowsToEnd(document, this.#withLeftOut(from, rows));
    return this.#do(changes, `${this.#namesOf(rows)} ${words}`);
  }

  /** Whether rows can go on today: items can, but for those of the Budget, and lines can't. */
  canPutOnToday(ids: readonly string[]): boolean {
    return ids.every((id) => this.#view.item(id) && !this.#household.isInBudget(id));
  }

  /** Puts items of the page `from` on today, at the time they were at, those that repeat just this
   *  once. */
  putOnToday(from: Paper, ids: readonly string[]): boolean {
    const now = clock.get();
    const changes = ids.flatMap((id) => {
      const item = this.#view.item(id);
      const current = item && this.#view.currentOf(item, now);
      const isOnToday =
        current && dayOf(whenShownIn(current.when, now.timeZone).starts) === now.today;
      if (!item || isOnToday) return [];
      const row = { is: "item", id, position: item.position, item } as const;
      const when = current
        ? putOn(current.when, { day: now.today, timeZone: now.timeZone })
        : startingOn(null, now.today);
      return changeWhen(row, when, current ?? null);
    });
    const isInSight = () => this.#isOn(from, ids);
    return this.#do(changes, `${this.#namesOf(ids)} ${are(ids)} on Today`, { isInSight });
  }

  /** The date someone holds of an item, as the calendar holds things: the one its page shows, or
   *  the one it's on now. Without any, it's as if it was on today. */
  dateOf(paper: Paper, id: string): HeldRow | null {
    const item = this.#view.item(id);
    if (!item) return null;
    const { today, timeZone } = clock.get();
    const date = this.#heldDate(paper, item);
    const when = date?.when ?? startingOn(null, today);
    const shown = whenShownIn(when, timeZone);
    return {
      id,
      place: placeOf(id, date?.occurrence ?? ""),
      occurrence: date?.occurrence ?? "",
      when,
      name: item.title,
      hue: hueOfItem(this.#view, item),
      minutes: lengthOf(shown) ?? usualLength,
      isTimeless: item.budget !== undefined,
      first: dayOf(shown.starts),
      last: lastDayOf(shown),
    };
  }

  /** The first and the last day that items are on, of the dates their page shows, or null when they
   *  aren't all on the same ones. */
  daysOf(paper: Paper, ids: readonly string[]): { first: string; last: string } | null {
    const { timeZone } = clock.get();
    const [one = null, ...others] = ids.map((id) => {
      const item = this.#view.item(id);
      const date = item ? this.#heldDate(paper, item) : null;
      const shown = date && whenShownIn(date.when, timeZone);
      return shown && { first: dayOf(shown.starts), last: lastDayOf(shown) };
    });
    const isSame = others.every((each) => each?.first === one?.first && each?.last === one?.last);
    return isSame ? one : null;
  }

  /** Puts items on a day of the calendar: at an hour, for as long as they last or an hour long, or on
   *  the day itself, without a time in its heading. Those that repeat go just this once, but give all
   *  their dates a first time. What leaves the page is in sight when the calendar names it there. */
  putOnDay(paper: Paper, ids: readonly string[], place: DayPlace): boolean {
    const now = clock.get();
    const moved = ids.flatMap((id) => {
      const item = this.#view.item(id);
      const thing = this.dateOf(paper, id);
      if (!item || !thing) return [];
      const date = this.#heldDate(paper, item);
      const when = whenHeldOn(rowOver(thing, place), now.timeZone);
      return when && !(date && isSameWhen(date.when, when)) ? [{ item, date, when }] : [];
    });
    const [only] = moved;
    if (!only) return false;
    const areNamed = moved.every(({ item, when }) => isNamedOver(place, item, when));
    const movedIds = moved.map(({ item }) => item.id);
    const isInSight = () => areNamed || this.#isOn(paper, movedIds);
    if (moved.length === 1 && only.date) {
      const date = { id: only.item.id, ...only.date };
      moveOnCalendar(this.#household, this.#doing, date, only.when, { isInSight });
      return true;
    }
    const changes = moved.flatMap(({ item, date, when }) => {
      if (date) return moveDate(item, date, when, this.#view.historyOf(item.id).changed);
      return changeWhen({ is: "item", id: item.id, position: item.position, item }, when, null);
    });
    const words = movedWords(only.when, now);
    const theirs = moved.length > 1 ? words.replace(/^is/, "are") : words;
    const repeating = moved.filter(({ item, date }) => date && changesOneDate(item));
    const once = repeating.filter(({ item, date, when }) => {
      return !timesAllDates(item, when) || dayOf(when.starts) !== date?.occurrence;
    }).length;
    const said = `${this.#namesOf(movedIds)} ${theirs}${onceWords(once, moved.length)}`;
    return this.#do(changes, said, { isInSight: () => repeating.length === 0 && isInSight() });
  }

  #datesToSkip(paper: Paper, ids: readonly string[]): Map<string, HeldDate> {
    const dates = new Map<string, HeldDate>();
    for (const id of paper.day === null ? [] : ids) {
      const item = this.#view.item(id);
      const date = item && changesOneDate(item) ? this.#heldDate(paper, item) : null;
      if (date) dates.set(id, { id, ...date });
    }
    return dates;
  }

  #heldDate(paper: Paper, item: Item): OccurrenceValue | null {
    const listed = this.#listedOn(paper).find((date) => date.item.id === item.id);
    const current = listed ?? this.#view.currentOf(item, clock.get());
    return current ? { occurrence: current.occurrence, when: current.when } : null;
  }

  #listedOn({ day }: Paper): DatedItem[] {
    const now = clock.get();
    if (day === null) return [];
    return day === now.today ? onToday(this.#view, now) : datesBetween(this.#view, now, day, day);
  }

  /** Moves rows past the row above them, or below. A heading takes its lines along. */
  step(paper: Paper, ids: readonly string[], way: "up" | "down"): boolean {
    const { changes, rows } = this.#stepped(paper, ids, way);
    const isInSight = () => this.#isOn(paper, rows);
    return this.#do(changes, `${this.#namesOf(rows)} moved ${way}`, { isInSight });
  }

  /** Whether rows can move past the row above them, or below. */
  canStep(paper: Paper, ids: readonly string[], way: "up" | "down"): boolean {
    return this.#stepped(paper, ids, way).changes.length > 0;
  }

  /** Whether an item is above the first of these rows, for them to go inside. */
  canPutInside(paper: Paper, ids: readonly string[]): boolean {
    return !paper.rules && paper.day === null && this.#putInside(paper, ids) !== null;
  }

  /** Puts rows inside the item above the first of them, which unfolds. */
  putInside(paper: Paper, ids: readonly string[]): boolean {
    const put = this.#putInside(paper, ids);
    if (!put) return false;
    const into = named(this.#view.item(put.parentId)?.title || "No name");
    const words = `${this.#namesOf(put.rows)} ${are(put.rows)} inside ${into}`;
    this.#showInside(paper, put.parentId, put.rows);
    return this.#do(put.changes, words, { isInSight: () => this.#isOn(paper, put.rows) });
  }

  /** Takes rows out of the item the first of them is in, to the place after it. */
  takeOut(ids: readonly string[]): boolean {
    const parentId = this.#row(ids[0])?.parentId ?? "";
    const from = this.#view.item(parentId);
    if (!from || from.space) return false;
    const rows = this.#rowsBeside(parentId, ids);
    const outer = { id: from.parentId, rows: this.#view.rowsIn(from.parentId) };
    const words = `${this.#namesOf(rows)} ${are(rows)} out of ${named(from.title || "No name")}`;
    return this.#do(takeOut(outer, parentId, rows), words, { isInSight: () => true });
  }

  /** Sends rows to the end of a space. Those on a day stay on its page `from`, and so does the item
   *  that has a page of its own. Done tasks that the page leaves out go along with their heading.
   *  Calls `undone` once someone undoes it. */
  send(
    ids: readonly string[],
    spaceId: string,
    { from, undone }: { from?: Paper; undone?: () => void } = {},
  ): boolean {
    if (ids.some((id) => this.#isHabit(id))) {
      this.sayWhyTheyStay(ids);
      return false;
    }
    const view = this.#view;
    const rows = this.#outermost(ids).filter((id) => this.#row(id)?.parentId !== spaceId);
    const { words, changesWhoSees } = this.#nowIn(rows, spaceId);
    const space = { id: spaceId, rows: view.rowsIn(spaceId) };
    const only = rows.length === 1 ? view.item(rows[0] ?? "") : undefined;
    const all = from ? this.#withLeftOut(from, rows) : rows;
    const changes = only ? moveToSpace(only, space) : moveRowsToEnd(space, all);
    const stays = from !== undefined && (from.day !== null || rows.includes(from.id));
    return this.#do(changes, `${this.#namesOf(rows)} ${words}`, {
      isInSight: () => stays && !changesWhoSees,
      undone,
    });
  }

  /** Whether rows can go to a space. Nothing leaves the Budget, and no habit leaves Habits. */
  canSend(ids: readonly string[]): boolean {
    return !ids.some((id) => this.#household.isInBudget(id) || this.#isHabit(id));
  }

  /** Sends rows to one of the places that the rules of their page have for them. */
  sendWithin(paper: Paper, ids: readonly string[], placeId: string): boolean {
    return this.#doMoved(paper, paper.rules?.send(this.#view, ids, placeId) ?? null);
  }

  /** Says why rows dropped where they can't land stay where they were, when their place is why. */
  sayWhyTheyStay(ids: readonly string[]) {
    if (ids.some((id) => this.#isHabit(id))) messages.say("Habits stay in Habits");
    else if (!this.canSend(ids)) messages.say("What’s in the Budget stays in the Budget");
  }

  /** Deletes rows. On a page `from` that lists what's on a day, something that repeats only loses the
   *  date it's there for. A habit someone did keeps those days. Calls `deleted` once they are, and
   *  `undone` once someone undoes it. */
  delete(
    ids: readonly string[],
    { from, deleted, undone }: { from?: Paper; deleted?: () => void; undone?: () => void } = {},
  ) {
    const rows = this.#outermost(ids);
    const dates = from ? this.#datesToSkip(from, rows) : new Map<string, HeldDate>();
    const [only] = rows.length === 1 ? dates.values() : [];
    if (only) {
      if (skipOne(this.#household, this.#doing, only, { undone })) deleted?.();
      return;
    }
    const names = this.#namesOf(rows);
    const isPicture = rows.length === 1 && this.#isPicture(rows[0]);
    const words = isPicture
      ? "The picture is deleted"
      : rows.length === 1
        ? `${names} is deleted${saysOfDays(this.#view, rows[0] ?? "")}`
        : `${names} deleted${onceWords(dates.size, rows.length)}`;
    const { today } = clock.get();
    const changes = rows.flatMap((id) => {
      const date = dates.get(id);
      const item = this.#view.item(id);
      if (!date || !item) return deletesOf(this.#view, id);
      return skipDate(item, date.occurrence, this.#view.historyOf(id), today);
    });
    if (this.#do(changes, words, { undone })) deleted?.();
  }

  /** The rows that move when someone takes hold of one: itself, or a heading with its lines, of
   *  those the page shows. None when it can't move. */
  heldWith(paper: Paper, id: string): string[] {
    if (paper.rules) return paper.rules.movesAlong(this.#view, id);
    if (paper.day !== null) return this.canPutOnToday([id]) ? [id] : [];
    return movesAlong(paper.rowsIn(this.#view, this.#row(id)?.parentId ?? ""), id);
  }

  /** What a row says, as plain words. */
  nameOf(id: string): string {
    const row = this.#row(id);
    if (!row) return "";
    if ("title" in row) return row.title || "No name";
    const words = shownIn(piecesOf(row.text, this.#nameOf)).trim();
    return words || (row.kind === LineKind.PICTURE ? "Picture" : "An empty line");
  }

  /** Whether a row is a heading, which can't go inside an item. */
  isHeading(id: string): boolean {
    const line = this.#view.rows.line.get(id);
    const [row] = line ? documentRows(line.parentId, [], [line]) : [];
    return row !== undefined && isHeading(row);
  }

  get #view(): HouseholdView {
    return this.#household.view.get();
  }

  #row(id = "") {
    const { item, line } = this.#view.rows;
    return item.get(id) ?? line.get(id);
  }

  #isHabit(id: string): boolean {
    return this.#view.item(id)?.habit !== undefined;
  }

  #isPicture(id = ""): boolean {
    return this.#view.rows.line.get(id)?.kind === LineKind.PICTURE;
  }

  #outermost(ids: readonly string[]): string[] {
    const all = new Set(ids);
    return ids.filter((id) => {
      for (let up = this.#row(id); up; up = this.#row(up.parentId)) {
        if (up.id !== id && all.has(up.id)) return false;
      }
      return this.#row(id) !== undefined;
    });
  }

  #rowsBeside(parentId: string, ids: readonly string[]): string[] {
    return this.#view
      .rowsIn(parentId)
      .filter((row: DocumentRow) => ids.includes(row.id))
      .map(({ id }) => id);
  }

  #withLeftOut(paper: Paper, ids: readonly string[]): string[] {
    const view = this.#view;
    const along = ids.flatMap((id) => {
      if (!this.isHeading(id)) return [id];
      const all = movesAlong(view.rowsIn(this.#row(id)?.parentId ?? ""), id);
      return all.filter((each) => ids.includes(each) || paper.leavesOut(view, each));
    });
    return [...new Set(along)];
  }

  #stepped(paper: Paper, ids: readonly string[], way: "up" | "down") {
    if (paper.rules) {
      const { ids: rows, changes } = paper.rules.step(this.#view, ids, way) ?? noneMoved;
      return { changes, rows };
    }
    if (paper.day !== null) return { changes: [], rows: [] };
    const along = ids.flatMap((id) => this.heldWith(paper, id));
    const parentId = this.#row(ids[0])?.parentId ?? "";
    const rows = this.#rowsBeside(parentId, along);
    const document = { id: parentId, rows: this.#view.rowsIn(parentId) };
    const shown = paper.rowsIn(this.#view, parentId);
    return { changes: stepRows(document, this.#withLeftOut(paper, rows), way, shown), rows };
  }

  #putInside(paper: Paper, ids: readonly string[]) {
    const parentId = this.#row(ids[0])?.parentId ?? "";
    const rows = this.#rowsBeside(parentId, ids);
    if (rows.some((id) => this.isHeading(id))) return null;
    const shown = paper.rowsIn(this.#view, parentId);
    const put = putInside(shown, rows, (id) => this.#view.rowsIn(id));
    return put && { ...put, rows };
  }

  #showInside(paper: Paper, itemId: string, rows: readonly string[]) {
    paper.unfold(itemId);
    for (const id of rows) paper.noteTyped(id);
  }

  #nowIn(ids: readonly string[], parentId: string): NowIn {
    const view = this.#view;
    const into = view.item(parentId);
    const isShared = this.#isShared(into?.spaceId);
    const changesWhoSees = ids.some((id) => this.#isShared(this.#row(id)?.spaceId) !== isShared);
    const sees = isShared ? ", which everyone sees" : ", which only you see";
    const where = into?.space
      ? `in ${spaceName(view, parentId)}`
      : `inside ${named(into?.title || "No name")}`;
    return { words: `${are(ids)} ${where}${changesWhoSees ? sees : ""}`, changesWhoSees };
  }

  #isShared(spaceId = ""): boolean {
    return this.#view.item(spaceId)?.space?.shared ?? false;
  }

  #namesOf(ids: readonly string[]): string {
    const [id = ""] = ids;
    if (ids.length > 1) return `${ids.length} lines`;
    return this.#isPicture(id) ? "The picture" : named(this.nameOf(id));
  }

  #doMoved(paper: Paper, moved: MovedRows | null): boolean {
    const { ids, changes, into } = moved ?? noneMoved;
    const words = `${this.#namesOf(ids)} ${into ? `${are(ids)} in ${into}` : "moved"}`;
    return this.#do(changes, words, { isInSight: () => this.#isOn(paper, ids) });
  }

  #isOn(paper: Paper, ids: readonly string[]): boolean {
    if (paper.day === null) return paper.inOrder(this.#view, ids).length === ids.length;
    const listed = new Set(this.#listedOn(paper).map(({ item }) => item.id));
    return ids.every((id) => listed.has(id));
  }

  #do(changes: ChangeValue[], words: string, { isInSight, undone }: Saying = {}): boolean {
    if (changes.length === 0) return false;
    const done = this.#doing.make(...changes);
    if (!done) return false;
    if (isInSight?.()) {
      messages.speak(words);
      return true;
    }
    messages.sayAbout(done, words, () => {
      this.#doing.takeBack(done);
      undone?.();
    });
    return true;
  }
}

type NowIn = { words: string; changesWhoSees: boolean };

type Saying = { isInSight?: () => boolean; undone?: (() => void) | undefined };

const justMoved: NowIn = { words: "moved", changesWhoSees: false };

const noneMoved: MovedRows = { ids: [], changes: [], into: null };

const onceWords = (once: number, all: number) =>
  once === 0 ? "" : once === all ? ", just this once" : `, ${once} of them just this once`;

const are = (rows: readonly string[]) => (rows.length === 1 ? "is" : "are");
