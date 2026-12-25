import {
  type ChangeValue,
  change,
  idsChangedBy,
  type Things,
  takesBack,
  takesBackInDraft,
  type Undoing,
} from "@foyer/shared";
import { messages } from "../frame/messages";
import { Store } from "../frame/store";
import { clock } from "../household/clock";
import { changesDrafted, idsDrafted } from "../household/drafted";
import type { Household } from "../household/household";
import type { HouseholdView } from "../household/view";
import type { PictureFiles } from "../sync/sync";

/** Words someone typed in a row or a title: what it said before, or null when that made the row, what
 *  it says now, and what was chosen in it before, which is where the caret goes back to. */
export type Typed<Place extends { id: string }> = {
  at: Place;
  before: string | null;
  after: string;
  from: number;
  to: number;
  /** Whether the row that these words made still has only what it was made with, for words that made
   *  one. */
  hasNoMore?: (now: Things) => boolean;
};

/** Where words are typed and changes are made, for taking them back. */
export type Pages<Place extends { id: string }> = {
  /** Whether a row or a title still says what was typed there. */
  areAsLeft(typed: Typed<Place>): boolean;
  /** Puts back what was typed over. False when it can't be written in, which it says. */
  putBack(typed: Typed<Place>): boolean;
  /** Makes changes. False when they can't be made, which it says. */
  make(...changes: ChangeValue[]): boolean;
  /** Makes the changes that take something back. False when they can't be made, which it says. */
  makeBack(...changes: ChangeValue[]): boolean;
  /** Leaves the row without words that someone is in, inside one of these. False when they're in
   *  none. */
  leaveEmptyRowIn(ids: readonly string[]): boolean;
};

/** One thing someone did, which can be taken back as a whole. */
export type Done = { readonly id: number };

type Back = Pick<Undoing, "changes" | "newIds">;

type ChangesBack = (now: HouseholdView) => Back | null;

type Part<Place extends { id: string }> =
  | { typed: Typed<Place> }
  | { undoing: ChangesBack; ids: readonly string[] };

type Entry<Place extends { id: string }> = Done & {
  parts: Part<Place>[];
  ids: Set<string>;
  typedAt: number;
};

const nothingBack: Back = { changes: [], newIds: new Map() };

const mostKept = 50;

const typingPause = 1_000;

/** What someone did on the pages since the app opened, to take back one thing at a time, the last one
 *  first. Only what they did is taken back, and nothing that someone else has changed since. */
export class Undo<Place extends { id: string }> {
  /** Whether there's anything to take back. */
  readonly canTakeBack = new Store(false);
  readonly #household: Household;
  readonly #pages: Pages<Place>;
  readonly #entries: Entry<Place>[] = [];
  readonly #newIds = new Map<string, string>();
  #last = 0;
  #together: Entry<Place> | null = null;

  constructor(household: Household, pages: Pages<Place>) {
    this.#household = household;
    this.#pages = pages;
  }

  /** Makes changes as one thing someone did. Gives null when they can't be made, which it says, or
   *  there's nothing to change. */
  make(...changes: ChangeValue[]): Done | null {
    const undoing = this.#changed(changes);
    const ids = changes.flatMap(idsChangedBy);
    return undoing && this.#note({ undoing, ids }, changes.flatMap(idsToTidy));
  }

  /** Adds a picture with changes that make its line, as part of something they did when that was the
   *  last thing. */
  addPicture(files: PictureFiles, changes: ChangeValue[], done: Done | null): Done {
    const undoing = this.#changedBy(changes, () => this.#household.makePicture(files, ...changes));
    const last = this.#entries.at(-1);
    const ids = changes.flatMap(idsChangedBy);
    if (!done || last?.id !== done.id) return this.#note({ undoing, ids }, ids);
    last.parts.push({ undoing, ids });
    return last;
  }

  /** Makes changes that follow from the last thing someone did, such as tidying what they left, and
   *  go with it when it's taken back, unless they're undone by then. Nothing follows from how a
   *  space is set, such as its colour. */
  follow(...changes: ChangeValue[]): boolean {
    const undoing = this.#changed(changes, { follows: true });
    const last = this.#together ?? this.#entries.findLast(({ ids }) => ids.size > 0);
    const ids = changes.flatMap(idsChangedBy);
    if (undoing && last && ids.some((id) => last.ids.has(id))) last.parts.push({ undoing, ids });
    return undoing !== null;
  }

  /** Notes words someone typed. What's typed in one row without a pause is taken back at once. */
  typed(typed: Typed<Place>) {
    if (typed.before === typed.after) return;
    const last = this.#entries.at(-1);
    const [part] = last?.parts.slice(-1) ?? [];
    const goesOn =
      last &&
      !this.#together &&
      part &&
      "typed" in part &&
      part.typed.at.id === typed.at.id &&
      part.typed.after === typed.before &&
      Date.now() - last.typedAt < typingPause;
    if (goesOn) {
      part.typed = { ...part.typed, after: typed.after };
      last.typedAt = Date.now();
      if (part.typed.before === typed.after) this.#drop(this.#entries.length - 1);
    } else this.#note({ typed }, [typed.at.id]).typedAt = Date.now();
  }

  /** Runs something whose parts are taken back together. */
  together<Result>(work: () => Result): Result {
    if (this.#together) return work();
    this.#last += 1;
    const entry = { id: this.#last, parts: [], ids: new Set<string>(), typedAt: 0 };
    this.#together = entry;
    try {
      return work();
    } finally {
      this.#together = null;
      if (entry.parts.length > 0) this.#keep(entry);
    }
  }

  /** The last thing someone did, for `joinSince`. */
  get last(): number {
    return this.#last;
  }

  /** Whether something someone did can still be taken back. */
  has(done: Done): boolean {
    return this.#entries.some(({ id }) => id === done.id);
  }

  /** Makes several things someone did one, which is taken back at once, of those that still can be.
   *  Null when none can. */
  join(all: readonly Done[]): Done | null {
    return this.#join(this.#entries.filter(({ id }) => all.some((done) => done.id === id)));
  }

  /** Makes everything done to a row since `last` one thing, which is taken back at once, under
   *  whichever ids the row had. */
  joinSince(last: number, id: string) {
    const ids = new Set([id]);
    const joined: Entry<Place>[] = [];
    for (const each of this.#entries.filter((entry) => entry.id > last).reverse()) {
      if (![...each.ids].some((changed) => ids.has(changed))) continue;
      for (const changed of each.ids) ids.add(changed);
      joined.unshift(each);
    }
    this.#join(joined);
  }

  /** Takes back one thing someone did, or the last one, and closes the message about it. False when
   *  there's nothing left of it to take back. When it can't be, it says why. */
  takeBack(done?: Done): boolean {
    this.#household.showArrived();
    const at = done
      ? this.#entries.findIndex(({ id }) => id === done.id)
      : this.#entries.length - 1;
    const entry = this.#drop(at);
    if (!entry) return false;
    messages.dropAbout(entry);
    const unmade = new Set<string>();
    for (const part of [...entry.parts].reverse()) {
      const isOfUnmade = "undoing" in part && part.ids.some((id) => unmade.has(id));
      if (isOfUnmade) continue;
      const isInTheWay = () => "undoing" in part && this.#pages.leaveEmptyRowIn(part.ids);
      const putBack = this.#puttingBack(part) ?? (isInTheWay() ? this.#puttingBack(part) : null);
      if (!putBack) {
        messages.say("It has changed since, so it can’t be undone");
        return true;
      }
      if (!putBack()) return true;
      if ("typed" in part && !this.#household.view.get().has(part.typed.at.id)) {
        unmade.add(part.typed.at.id);
      }
    }
    return true;
  }

  /** Forgets all of it, once what's shown isn't what it was done to, such as when a draft opens. */
  forget() {
    this.#entries.length = 0;
    this.#newIds.clear();
    this.canTakeBack.set(false);
  }

  /** Forgets what was done to something that was never kept, such as a space nobody named. */
  forgetAbout(id: string) {
    const isAbout = (part: Part<Place>) =>
      "typed" in part ? part.typed.at.id === id : part.ids.includes(id);
    const others = this.#entries.filter(({ parts }) => !parts.some(isAbout));
    this.#entries.splice(0, this.#entries.length, ...others);
    this.canTakeBack.set(others.length > 0);
  }

  /** The last thing someone did to a row, or null when none of it can be taken back. */
  lastDoneTo(id: string): Done | null {
    const entries = this.#together ? [...this.#entries, this.#together] : this.#entries;
    return entries.findLast(({ ids }) => ids.has(id)) ?? null;
  }

  /** Whether words someone typed there can still come back. */
  hasWordsFor(id: string): boolean {
    return this.#entries.some(({ parts }) =>
      parts.some((part) => "typed" in part && part.typed.at.id === id),
    );
  }

  #join(entries: readonly Entry<Place>[]): Entry<Place> | null {
    const [first] = entries;
    if (!first) return null;
    const parts = entries.flatMap((each) => each.parts);
    const ids = new Set(entries.flatMap((each) => [...each.ids]));
    const others = this.#entries.filter((each) => each === first || !entries.includes(each));
    this.#entries.splice(0, this.#entries.length, ...others);
    return Object.assign(first, { parts, ids, typedAt: 0 });
  }

  #puttingBack(part: Part<Place>): (() => boolean) | null {
    if ("typed" in part) {
      const { typed } = part;
      return this.#pages.areAsLeft(typed) ? () => this.#pages.putBack(typed) : null;
    }
    const back = part.undoing(this.#household.view.get());
    return back && (() => this.#makeBack(back));
  }

  #makeBack({ changes, newIds }: Back): boolean {
    const isMade = this.#pages.makeBack(...changes.map((each) => this.#withIdNow(each)));
    if (isMade) for (const [id, newId] of newIds) this.#newIds.set(id, newId);
    return isMade;
  }

  #withIdNow(each: ChangeValue): ChangeValue {
    if (each.case !== "debtDeleteStatement") return each;
    const statementId = this.#idNow(each.value.statementId);
    return change({ case: "debtDeleteStatement", value: { statementId } });
  }

  #idNow(id: string): string {
    const newId = this.#newIds.get(id);
    return newId === undefined ? id : this.#idNow(newId);
  }

  #changed(changes: readonly ChangeValue[], { follows = false } = {}): ChangesBack | null {
    if (changes.length === 0) return null;
    const shown = this.#household.view.get();
    let isMade = true;
    const undoing = this.#changedBy(
      changes,
      () => {
        isMade = !this.#wereForClosedDraft(changes, shown) && this.#pages.make(...changes);
      },
      follows,
    );
    return isMade ? undoing : null;
  }

  #wereForClosedDraft(changes: readonly ChangeValue[], shown: HouseholdView): boolean {
    const isClosed = shown.draft !== null && this.#household.view.get().draft === null;
    return isClosed && changesDrafted(shown, changes).length > 0;
  }

  #changedBy(changes: readonly ChangeValue[], make: () => void, follows = false): ChangesBack {
    this.#household.showArrived();
    const before = this.#household.view.get();
    make();
    const after = this.#household.view.get();
    const { today } = clock.get();
    const { draft } = before;
    const idNow = (id: string) => this.#idNow(id);
    if (!draft) {
      const undoing = takesBack(before.rows, after.rows, changes, today);
      return (now) => {
        if (follows && undoing.isAsBefore(now.rows)) return nothingBack;
        return undoing.isAsLeft(now.rows, idNow) ? undoing : null;
      };
    }
    const drafted = changesDrafted(before, changes);
    const ids = idsDrafted(before, drafted).filter((id) => before.has(id) || after.has(id));
    const others = changes.filter((each) => !drafted.includes(each));
    const planned = takesBack(before.rows, after.rows, others, today);
    const inDraft = takesBackInDraft(draft.id, ids, draftedIn(before), draftedIn(after));
    return (now) => {
      const back = inDraft(draftedIn(now), now.asPlanned.rows.item);
      if (!back || !planned.isAsLeft(now.rows, idNow)) return null;
      return { changes: [...planned.changes, ...back], newIds: planned.newIds };
    };
  }

  #note(part: Part<Place>, ids: readonly string[]): Entry<Place> {
    let entry = this.#together;
    if (!entry) {
      this.#last += 1;
      entry = { id: this.#last, parts: [], ids: new Set(), typedAt: 0 };
      this.#keep(entry);
    }
    entry.parts.push(part);
    for (const id of ids) entry.ids.add(id);
    return entry;
  }

  #keep(entry: Entry<Place>) {
    this.#entries.push(entry);
    if (this.#entries.length > mostKept) this.#entries.shift();
    this.canTakeBack.set(true);
  }

  #drop(at: number): Entry<Place> | undefined {
    const [entry] = at < 0 ? [] : this.#entries.splice(at, 1);
    this.canTakeBack.set(this.#entries.length > 0);
    return entry;
  }
}

const changesOfSpace = ["spaceSetColour", "spaceSetShared", "spaceSetShowDone", "spaceSetArchived"];

function idsToTidy(change: ChangeValue): string[] {
  return changesOfSpace.includes(change.case ?? "") ? [] : idsChangedBy(change);
}

function draftedIn({ rows }: HouseholdView) {
  return rows.budgetDraftChange.values();
}
