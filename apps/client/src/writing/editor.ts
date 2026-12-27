import {
  addAt,
  addOver,
  addPicture,
  addRow,
  addTaskOn,
  buildsOn,
  type ChangeValue,
  change,
  changeHabitColour,
  changeIcon,
  changeRepeat,
  changesOneDate,
  changeTick,
  changeTimes,
  changeWhen,
  type DocumentRow,
  dayOf,
  hasOnlyWhatTheyGave,
  holdsOf,
  holdsWords,
  idsChangedBy,
  joinToAbove,
  lastDayOf,
  leaveBudgetItem,
  leaveRow,
  limitTitle,
  linkChoices,
  makeTask,
  moveAll,
  moveToSpace,
  newId,
  newRow,
  type OccurrenceValue,
  occurrencesBetween,
  openLine,
  placeAfter,
  plainText,
  putOnPage,
  type Repeating,
  type RowKind,
  type SpaceColour,
  spaceNameLimit,
  startHabitAgain,
  stopTask,
  textLimit,
  textOf,
  timeOf,
  timesAllDates,
  titleAndAmount,
  turnRow,
  turnsIntoText,
  typedStart,
  type WhenValue,
  type Written,
  shownIn as whenShownIn,
} from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { ItemIcon } from "../design/item-icons";
import { whenStill } from "../design/stillness";
import { messages, named } from "../frame/messages";
import type { Places } from "../frame/places";
import { Store } from "../frame/store";
import { archivedWords } from "../household/archiving";
import { calendarAt } from "../household/calendar-at";
import { clock } from "../household/clock";
import { movedWords } from "../household/date-words";
import { type Household, offlineBudgetWords } from "../household/household";
import { linkedName, spaceName } from "../household/item-facts";
import { timedAllWords } from "../household/repeat-words";
import type { HouseholdView } from "../household/view";
import type { Photos } from "../pictures/photos";
import { Pictures } from "../pictures/pictures";
import { nameProblem } from "../sync/rows";
import type { PictureFiles, Sync } from "../sync/sync";
import type { Writing } from "../sync/writing";
import { WritingInDraft } from "../sync/writing-in-draft";
import { type LineType, typeOf } from "./line-types";
import { Moves } from "./moves";
import { changedSpace, makeSpace, type NewSpace, startSpace } from "./new-space";
import { OpenedLines } from "./opened-lines";
import type { ListRules, Paper } from "./paper";
import { type SlashChoice, slashChoices, slashWord } from "./slash";
import { rowBefore, type Spot } from "./spot";
import { type Done, type Typed, Undo } from "./undo";
import {
  editedTo,
  hasStyle,
  linkTyped,
  movedCaret,
  type NameOf,
  type Piece,
  partedAt,
  piecesOf,
  shownIn,
  storedCaret,
  withLink,
  withStyle,
} from "./words";

/** What a tool opens in the keyboard's place. Those from `budgetKind` on are the Budget's. */
export type Panel =
  | "type"
  | "date"
  | "space"
  | "icon"
  | "budgetKind"
  | "amount"
  | "often"
  | "due"
  | "paid"
  | "owed"
  | "rate";

/** Where someone is on a page: in a row, or in the page's title. */
export type At = { paper: Paper; id: string; parentId: string; isTitle: boolean };

/** What someone is on, with the words in it as they're stored and the part of what's shown that's
 *  chosen, which is where the caret is when it's nothing. */
export type On = At & {
  text: string;
  from: number;
  to: number;
  /** Whether they're typing, and not only using a tool on it. */
  typing: boolean;
  panel: Panel | null;
};

/** Where the caret has to go, once the field it goes in can take it. */
export type WantedCaret = { id: string; from: number; to: number };

/** The list `/` opens: what it offers, and which of it Return takes. */
export type Slash = { choices: SlashChoice[]; lit: number };

/** The list `@` opens: what can be linked in place of the words between two places, nearest first,
 *  and which of it Return takes. */
export type Linking = {
  choices: { id: string; name: string }[];
  from: number;
  to: number;
  /** Whether the line becomes the link, and typing stops there. */
  takesLine: boolean;
  lit: number;
};

type Draft = { id: string; changes: ChangeValue[] };

type Redated = { id: string; all: readonly Done[] };

type LineToLink = { id: string; since: number };

/** What someone writes on the pages, one row at a time, and what each key and tool does to it. A new
 *  row stays on this device until there's something in it, and so does a line that was opened. */
export class Editor {
  readonly on = new Store<On | null>(null);
  readonly slash = new Store<Slash | null>(null);
  readonly linking = new Store<Linking | null>(null);
  readonly wanted = new Store<WantedCaret | null>(null);
  /** What's open in the panel, by the name of each part that opens something, such as its fields or
   *  its month. Opening a panel starts over. */
  readonly openInPanel = new Store<Readonly<Record<string, string>>>({});
  /** Moves and deletes rows, one or several at once. */
  readonly moves: Moves;
  readonly pictures: Pictures;
  /** Whether there's anything to take back, counting what someone still types in a panel or a new
   *  row. */
  readonly canTakeBack = new Store(false);
  /** How many times something was taken back since the app opened. */
  readonly timesTakenBack = new Store(0);
  readonly #undo: Undo<At>;
  readonly #household: Household;
  readonly #sync: Sync;
  readonly #places: Places;
  readonly #papers = new Set<Paper>();
  readonly #made = new Set<string>();
  readonly #changedPages = new Set<string>();
  readonly #madeAtHours = new Set<string>();
  readonly #openedLines = new OpenedLines();
  #writing: Writing | WritingInDraft | null = null;
  #row: Draft | null = null;
  #opened: Draft | null = null;
  #newSpace: NewSpace | null = null;
  #nameBefore = "";
  #redated: Redated | null = null;
  #timing: string | null = null;
  #addsOn: string | null = null;
  #justAdded: string | null = null;
  #slashLeft = false;
  #linkLeftAt: number | null = null;
  #wordsToLink: { from: number; to: number } | null = null;
  #lineToLink: LineToLink | null = null;
  #beforeSlash = 0;
  #typesOn = false;
  #madeBack: readonly ChangeValue[] = [];
  #typing: readonly ChangeValue[] = [];
  #becomes: string | null = null;
  #isMakingSpace = false;

  constructor(household: Household, sync: Sync, places: Places, photos: Photos) {
    this.#household = household;
    this.#sync = sync;
    this.#places = places;
    this.#undo = new Undo(household, {
      areAsLeft: (typed, now) => this.#isAsTyped(typed, now),
      putBack: (typed) => this.#putBack(typed),
      puttingBack: (typed, now) => this.#puttingBack(typed, now),
      make: (...changes) => this.#makeOrKeep(...changes),
      makeBack: (...changes) => this.#makeBack(...changes),
      canMakeBack: (changes, now) => this.#canMakeBack(changes, now),
      emptyRowIn: (ids) => this.#emptyRowIn(ids),
      leaveEmptyRowIn: (ids) => this.#leaveEmptyRowIn(ids),
    });
    this.#undo.canTakeBack.follow(() => this.#lookForDone());
    this.moves = new Moves(household, this, this.nameOf);
    this.pictures = new Pictures(household, this, photos);
  }

  /** Follows the household and where someone is until the function it gives is called. */
  follow(): () => void {
    const stops = [
      this.#household.draft.follow(() => {
        this.stop();
        this.#undo.forget();
      }),
      this.#household.view.follow(() => this.#viewChanged()),
      this.#household.writers.follow(() => this.#viewChanged()),
      this.#household.staysOpen.follow(() => this.#leaveIfClosed()),
      this.#household.connection.online.follow(() => this.#connectionChanged()),
      this.#household.bringBackBy((spaceId) => this.setSpaceArchived(spaceId, false)),
      this.#places.place.follow(() => this.#pageChanged()),
      this.#places.inUse.follow(() => this.#pageUsed()),
    ];
    return () => {
      this.stop();
      for (const stop of stops) stop();
    };
  }

  /** The row someone is on, or null on a title. */
  row(on: At | null = this.on.get()): DocumentRow | null {
    if (!on || on.isTitle) return null;
    return this.#rowsIn(on.parentId).find(({ id }) => id === on.id) ?? null;
  }

  /** The item someone is on, or null on a line. */
  item(on: At | null = this.on.get()): Item | null {
    return on ? (this.#view.item(on.id) ?? null) : null;
  }

  /** The name of an item a link leads to. */
  nameOf: NameOf = (itemId) => linkedName(this.#view, itemId);

  /** Whether this row, or a page's title, can be written in now. When it can't, `why` says so. */
  canWrite(id: string): boolean {
    if (this.#isDraft(id) || this.isNewSpace(id)) return true;
    if (this.#household.isArchived(id)) return false;
    if (!this.#household.isDrafted(id)) return this.#sync.canWrite(id);
    return this.#household.connection.online.get() && !this.#household.isTakenOut(id);
  }

  /** Whether this is a space that was just made, and has no name yet. */
  isNewSpace(id: string): boolean {
    return this.#newSpace?.id === id;
  }

  /** Whether something was started at an hour of a day, or over several days, where it's named, and
   *  not as a row. */
  isAtHour(id: string): boolean {
    return this.#madeAtHours.has(id);
  }

  /** Whether someone just added this row, and hasn't left it since. */
  isAdded(id: string): boolean {
    return this.#justAdded === id;
  }

  /** Says why something can't be written in. */
  sayWhyNot(id: string) {
    this.#household.sayWhyNot(id);
  }

  /** Starts typing where the caret came in. Gives false when nobody can write there now. */
  enter(at: At, from: number, to: number): boolean {
    const on = this.on.get();
    const isSamePlace = on?.paper === at.paper && on.isTitle === at.isTitle;
    if (on && on.id === at.id && isSamePlace && this.#isWriting(at.id)) {
      this.on.set({ ...on, from, to, typing: true, panel: null });
      return true;
    }
    if (!this.canWrite(at.id)) {
      this.sayWhyNot(at.id);
      return false;
    }
    this.#leave(isSamePlace ? at.id : null);
    const draft = this.#isDraft(at.id);
    this.#writing = draft ? null : this.#write(at.id);
    if (!draft && !this.#writing) return false;
    const text = this.#storedAt(at);
    this.#nameBefore = text;
    this.#slashLeft = false;
    this.on.set({ ...at, text, from, to, typing: true, panel: null });
    this.#lookForLists();
    return true;
  }

  /** Puts the caret in a row or a title, or somewhere else in the one it's in. */
  goTo(at: At, from: number, to = from) {
    if (this.enter(at, from, to)) this.wanted.set({ id: at.id, from, to });
  }

  /** Whether this is a row, and can be written in now. */
  canWriteRow(id: string): boolean {
    const { item, line } = this.#view.rows;
    return (item.has(id) || line.has(id)) && this.canWrite(id);
  }

  /** Puts the caret in a row a page shows, or for null, in its title. */
  goToRow(paper: Paper, id: string | null, caret: number) {
    const { item, line } = this.#view.rows;
    const rowId = id ?? paper.id;
    const { parentId = "" } = item.get(rowId) ?? line.get(rowId) ?? {};
    const at = { paper, id: rowId, parentId, isTitle: id === null };
    this.goTo(at, Math.min(caret, this.#lengthAt(at)));
  }

  /** Notes that a field took the caret it was asked to. */
  took(wanted: WantedCaret) {
    if (this.wanted.get() === wanted) this.wanted.set(null);
  }

  /** Notes what's chosen in the words someone is on. */
  choose(id: string, from: number, to: number) {
    const on = this.on.get();
    if (!on || on.id !== id || (on.from === from && on.to === to)) return;
    this.on.set({ ...on, from, to });
    this.#writing?.type(on.text, this.#storedPlace(on, to));
    this.#lookForLinks();
  }

  /** The words someone is on as they're shown. */
  piecesOn(on: On): Piece[] {
    return this.item(on)
      ? [{ ...plain, text: on.text, shown: on.text, whole: false }]
      : piecesOf(on.text, this.nameOf);
  }

  /** Takes in what the field of a row says now, with the caret at `caret`. */
  type(id: string, value: string, caret: number) {
    const on = this.on.get();
    if (on?.id === id) this.#type(on, value, caret);
  }

  #type(on: On, value: string, caret: number): void {
    if (/[\r\n]/.test(value)) {
      this.#undo.together(() => this.#paste(value, caret));
      return;
    }
    const item = this.item(on);
    const edited = item
      ? { text: value, caret }
      : editedTo(this.piecesOn(on), value, Math.min(caret, value.length));
    const fits = item?.space
      ? Array.from(value.trim()).length <= spaceNameLimit
      : item
        ? limitTitle(value) === value
        : Array.from(edited.text).length <= textLimit;
    if (!fits) {
      this.wanted.set({ id: on.id, from: on.from, to: on.to });
      return;
    }
    if (item && on.paper.rules && !on.isTitle && /^#{1,2} /.test(value)) {
      const { asHeading } = on.paper.rules;
      const isHeading = this.#undo.together(() => {
        this.#say(value.replace(/^#+ /, ""), 0);
        return this.change((view, id) => asHeading(view, id));
      });
      if (!isHeading) this.#say(value, caret);
      return;
    }
    const start = this.#startTyped(on, edited);
    if (start) {
      this.#say(edited.text, edited.caret);
      this.#undo.together(() => {
        this.#say(start.text, 0);
        this.turn(start.kind);
      });
      return;
    }
    if (slashWord(on.text) === null) this.#beforeSlash = this.#undo.last;
    this.#say(edited.text, edited.caret);
    const now = this.on.get();
    if (now && shownIn(this.piecesOn(now)) !== value) {
      this.wanted.set({ id: now.id, from: now.from, to: now.to });
    }
    this.#lookForLists();
  }

  /** Does what a key does here beside typing, and says whether it did anything. */
  press(key: string, isRepeated: boolean): boolean {
    const on = this.on.get();
    if (!on) return false;
    const slash = this.slash.get();
    if (slash) {
      const by = { ArrowDown: 2, ArrowUp: -2, ArrowRight: 1, ArrowLeft: -1 }[key];
      if (by !== undefined) {
        const lit = Math.max(0, Math.min(slash.choices.length - 1, slash.lit + by));
        this.slash.set({ ...slash, lit });
        return true;
      }
      if (key === "Escape") {
        this.#slashLeft = true;
        this.slash.set(null);
        return true;
      }
      const choice = slash.choices[slash.lit];
      if (key === "Enter" && choice) {
        this.take(choice);
        return true;
      }
    }
    const linking = this.linking.get();
    if (linking) {
      const by = { ArrowDown: 1, ArrowUp: -1 }[key];
      if (by !== undefined) {
        const lit = Math.max(0, Math.min(linking.choices.length - 1, linking.lit + by));
        this.linking.set({ ...linking, lit });
        return true;
      }
      if (key === "Escape") {
        this.#linkLeftAt = linking.from;
        this.#wordsToLink = null;
        this.#lineToLink = null;
        this.linking.set(null);
        return true;
      }
      const choice = linking.choices[linking.lit];
      if (key === "Enter" && choice) {
        this.linkTo(choice.id);
        return true;
      }
    }
    if (key === "Enter") {
      this.#return(on);
      return true;
    }
    if (key === "Backspace" && on.from === 0 && on.to === 0) return this.#backspace(on, isRepeated);
    return false;
  }

  /** Turns the line someone is on into what they chose from the list `/` opens, or lets them pick
   *  pictures to go in its place, or what to link. */
  take({ kind }: SlashChoice) {
    if (kind === "link") {
      return this.#undo.together(() => {
        this.#say("", 0);
        this.#linkLine(this.#beforeSlash);
      });
    }
    this.#undo.together(() => {
      this.#say("", 0);
      this.turn(kind === LineKind.PICTURE ? LineKind.TEXT : kind);
    });
    if (kind === LineKind.PICTURE) this.pictures.pick();
  }

  /** Where pictures go for what someone is on, or null when they're nowhere a picture can go. */
  spot(): Spot | null {
    const on = this.on.get();
    if (!on || on.paper.rules || on.paper.onlyWords || on.paper.day !== null) return null;
    const { paper, parentId, id } = on;
    if (on.isTitle) return { paper, parentId: paper.id, rowId: null, aboveId: null };
    const rows = this.#rowsIn(parentId);
    const above = rows[rows.findIndex((row) => row.id === id) - 1];
    return { paper, parentId, rowId: id, aboveId: above?.id ?? null };
  }

  /** Adds a picture's line, as part of what someone did when `done` was the last thing. Someone
   *  typing goes on, unless the picture takes the place of the empty line they're in. Gives null when
   *  the document it goes in has gone. */
  addPicture(
    spot: Spot,
    files: PictureFiles,
    size: { width: number; height: number },
    done: Done | null,
  ): { id: string; done: Done } | null {
    const { paper, parentId, rowId } = spot;
    const on = this.on.get();
    if (on && on.id === rowId && !on.isTitle) {
      if (on.text === "" && !this.#isPicture(on)) this.#leaveToPicture(on);
      else this.#household.act(() => this.#writing?.save());
    }
    if (!this.#view.item(parentId)) return null;
    if (this.#household.isArchived(parentId)) {
      this.sayWhyNot(parentId);
      return null;
    }
    const rows = this.#rowsIn(parentId);
    const picture = { pictureId: files.pictureId, ...size };
    const { id, changes } = addPicture({ id: parentId, rows }, rowBefore(spot, rows), picture);
    const made: { done: Done | null } = { done: null };
    this.#withOpened(changes, (all) => {
      made.done = this.#undo.addPicture(files, all, done);
      return true;
    });
    paper.noteTyped(id);
    this.#changedPages.add(paper.id);
    return made.done && { id, done: made.done };
  }

  /** Notes that the photos someone picked for a page have come, or can't. When none is on its way
   *  any more, a page they left meanwhile with nothing in it goes the way of any other. */
  photosCame(pageId: string) {
    whenStill(() => {
      if (this.#stays(pageId)) return;
      if (this.#newSpace?.id === pageId) this.#dropNewSpace();
      else if (this.#opened?.id === pageId) this.#dropOpened();
      else if (this.#changedPages.has(pageId)) this.#leavePage(pageId);
    });
  }

  /** Starts typing in a picture's caption, unless someone is typing elsewhere or has left its
   *  page. */
  writeCaption(at: At) {
    if (this.on.get() || !this.#papers.has(at.paper)) return;
    this.goTo(at, this.#lengthAt(at));
  }

  /** Finds what's called as the chosen words are, to link it in their place. */
  link() {
    const on = this.on.get();
    if (!on || on.from === on.to || on.paper.rules || this.row(on)?.is !== "line") return;
    const chosen = shownIn(this.piecesOn(on)).slice(on.from, on.to);
    this.#wordsToLink = { from: on.from, to: on.to };
    this.#lookForLinks();
    if (!this.linking.get()) messages.say(`Nothing is called ${named(chosen.trim())}`);
  }

  /** Links an item where someone asked to. */
  linkTo(itemId: string) {
    const [on, linking] = [this.on.get(), this.linking.get()];
    if (!on || !linking) return;
    const { text, caret } = withLink(this.piecesOn(on), linking, itemId, this.nameOf);
    if (Array.from(text).length > textLimit) return;
    const line = this.#lineToLink;
    if (linking.takesLine && line) {
      this.#undo.together(() => this.#say(text.trimEnd(), caret - 1));
      this.#undo.joinSince(line.since, line.id);
      return this.stop();
    }
    this.#undo.together(() => this.#say(text, caret));
    this.#keepCaret();
    this.#lookForLists();
  }

  /** Stops writing, and settles what was left: a line without words goes away, and an item that
   *  nothing makes one is text again. */
  stop() {
    if (!this.on.get()) return;
    this.#leave(null);
    this.on.set(null);
    this.wanted.set(null);
    this.#closeLists();
  }

  /** Turns what someone is on into the type they chose, and closes the panel they chose it in. A link
   *  to something goes in place of the whole line, once they pick it from what's called as the line
   *  is, and turns into its name when they choose text. */
  turnInto(type: LineType) {
    const on = this.on.get();
    if (!on) return;
    if (type === "habit") return this.closePanel();
    if (type === "link") return this.#linkLine(this.#undo.last);
    if (type === "task" || type === "page" || type === "event") this.makeTask(type === "task");
    else if (type === LineKind.TEXT && typeOf(this.#view, on) === "link") {
      const name = shownIn(this.piecesOn(on)).trim();
      this.#say(name, name.length);
    } else this.turn(type);
    this.closePanel();
  }

  /** Turns what someone is on into another kind, keeping its words. */
  turn(kind: RowKind) {
    const on = this.on.get();
    if (!on) return;
    if (this.#isDraft(on.id) && on.text === "") return this.#turnNewRow(on, kind);
    this.#save();
    const row = this.row();
    if (!row) return;
    if (kind === "task" && row.is === "item") return this.makeTask(true);
    const rows = this.#rowsIn(on.parentId);
    const turned = turnRow({ id: on.parentId, rows }, row, kind, this.#holds(on.id));
    if (turned) this.#goOnWith(on, turned);
  }

  /** Makes the changes `how` gives to what someone is on, once what they typed is saved, and goes on
   *  in the row it becomes when that's another. Says whether it made any. */
  change(
    how: (view: HouseholdView, id: string) => Written | readonly ChangeValue[] | null,
  ): boolean {
    this.#settle();
    const on = this.on.get();
    const made = on && how(this.#view, on.id);
    if (!on || !made) return false;
    const written = "changes" in made ? made : { id: on.id, changes: made };
    return written.changes.length > 0 && this.#goOnWith(on, written);
  }

  /** Shows changes to what someone is on while they're still typing them in a panel, such as an
   *  amount. They're made once they go on, or with `keepTyped`. */
  typeChanges(changes: readonly ChangeValue[]) {
    this.#typing = changes;
    this.#showDrafts();
  }

  /** Makes everything typed so far a change, and leaves the caret where it is. */
  save() {
    this.#save();
  }

  /** Makes the changes someone was typing in a panel. */
  keepTyped() {
    const changes = this.#typing;
    if (changes.length === 0) return;
    this.#typing = [];
    this.#showDrafts();
    this.#make(...changes);
  }

  /** Makes what someone is on a task, or something else. */
  makeTask(task: boolean) {
    const on = this.on.get();
    if (!on || this.item(on)?.habit) return;
    if (this.#isDraft(on.id) && on.text === "" && on.paper.day === null) {
      return this.#turnNewRow(on, task ? "task" : LineKind.TEXT);
    }
    this.#save();
    const item = this.item();
    if (!item) {
      if (task) this.turn("task");
      return;
    }
    const { today, timeZone } = clock.get();
    const { changed = [] } = this.#view.historyOf(item.id);
    const page = { id: item.parentId, rows: this.#rowsIn(item.parentId) };
    const changes = task
      ? [...makeTask(item, changed, today, timeZone), ...putOnPage(item, page)]
      : on.isTitle
        ? stopTask(item, { ...this.#holds(item.id), rows: true })
        : stopTask(item, this.#holds(item.id));
    if (this.#make(...changes)) this.#goOnAs(on.id);
  }

  /** Changes when what someone is on is, or takes its date away. Something that repeats changes on one
   *  date, but for its first time, which all its dates get, with what else its panel sets about that
   *  time until it closes: its wheels give the hour, the minutes and the length one by one. */
  setWhen(when: WhenValue | null) {
    const on = this.on.get();
    const row = this.#rowOrTitle();
    if (!on || !row) return;
    const item = row.is === "item" ? row.item : null;
    const { timeZone, today } = clock.get();
    const current = item ? this.#view.currentOf(item, { today, timeZone }) : null;
    const { changed = [] } = item ? this.#view.historyOf(item.id) : {};
    const timesAll = item && when && current && this.#timesAll(item, when, current);
    const changes = timesAll
      ? changeTimes(item, when, current, changed)
      : changeWhen(row, when, current);
    if (!this.#redate(on, changes)) return;
    if (timesAll) this.#timing = item.id;
    if (this.#stopsOffItsHour(on, when)) return;
    if (!item || !when || !current || !changesOneDate(item)) return;
    const { occurrence } = current;
    const words = timesAll
      ? timedAllWords(item, occurrence, when, { today, timeZone })
      : `${movedWords(when, { today, timeZone })}, just this once`;
    const said = `${named(item.title || "No name")} ${words}`;
    if (timesAll && dayOf(when.starts) === occurrence) {
      return messages.sayAbout(this.lastDoneTo(item.id), said);
    }
    messages.sayAbout(this.lastDoneTo(item.id), said, {
      title: "Move them all",
      go: () => {
        const isMade = this.#make(...moveAll(item, changed, occurrence, when));
        if (isMade) this.#noteRedated(item.id);
      },
    });
  }

  /** Makes what someone is on repeat some other way, or stop repeating. It goes to the first date of
   *  how it repeats now when the one it's on isn't one of them. */
  setRepeat(repeating: Repeating | null) {
    const on = this.on.get();
    const row = this.#rowOrTitle();
    if (!on || !row) return;
    const item = row.is === "item" ? row.item : null;
    const current = item ? this.#view.currentOf(item, clock.get()) : null;
    if (!this.#redate(on, changeRepeat(row, repeating, current, clock.get().today))) return;
    this.#stopsOffItsHour(on, this.item()?.when ?? null);
  }

  /** Picks the icon of what someone is on, or none. */
  setIcon(icon: ItemIcon | null) {
    const item = this.item();
    if (item) this.#make(changeIcon(item.id, icon ?? ""));
  }

  /** Moves what someone is on to the end of a space. */
  moveTo(spaceId: string) {
    const on = this.on.get();
    if (!on) return;
    this.#save();
    if (on.paper.day === null) {
      this.stop();
      this.moves.send([on.id], spaceId, on.isTitle ? { from: on.paper } : {});
      return;
    }
    const item = this.item();
    if (!item || item.spaceId === spaceId) return;
    const moved =
      item.title === ""
        ? this.#make(...moveToSpace(item, { id: spaceId, rows: this.#rowsIn(spaceId) }))
        : this.moves.send([item.id], spaceId, { from: on.paper });
    if (moved) this.closePanel();
  }

  /** Whether what someone is on can go inside the item above it, or out of the one it's in. */
  placesFor(on: On | null): { inside: boolean; out: boolean } {
    const row = this.row(on);
    if (!on || !row || on.paper.rules || on.paper.day !== null)
      return { inside: false, out: false };
    const rows = on.paper.rowsIn(this.#view, on.parentId);
    const above = rows[rows.findIndex(({ id }) => id === on.id) - 1];
    return { inside: above?.is === "item", out: on.parentId !== on.paper.id };
  }

  /** Puts what someone is on inside the item above it, which unfolds. */
  putInside() {
    this.#moveInOrOut((on) => !this.#isPicture(on) && this.moves.putInside(on.paper, [on.id]));
  }

  /** Takes what someone is on out of the item it's in, to the place after it. */
  takeOut() {
    this.#moveInOrOut((on) => on.parentId !== on.paper.id && this.moves.takeOut([on.id]));
  }

  /** Moves what someone is on past the row above it, or below. */
  step(way: "up" | "down") {
    this.#moveOn((on) => !on.isTitle && this.moves.step(on.paper, [on.id], way));
  }

  /** Deletes what someone is on, and stops typing there. */
  deleteOn(on: On) {
    if (on.paper.rules) this.stop();
    this.moves.delete([on.id], {
      deleted: () => {
        if (this.on.get()?.id === on.id) this.stop();
      },
    });
  }

  /** Makes the chosen words bold or italic, or plain again. */
  setStyle(style: "bold" | "italic") {
    const on = this.on.get();
    if (!on || on.from === on.to || this.item(on) || on.paper.rules) return;
    const text = withStyle(this.piecesOn(on), on.from, on.to, style);
    if (Array.from(text).length > textLimit) return;
    this.#say(text, on.to);
    this.on.set({ ...this.#now(on), from: on.from, to: on.to });
    this.#keepCaret();
  }

  /** Whether all the chosen words are bold, or italic. */
  hasStyle(on: On, style: "bold" | "italic"): boolean {
    return hasStyle(this.piecesOn(on), on.from, on.to, style);
  }

  /** Opens a panel for what someone is on, in the keyboard's place, or closes the one that's open.
   *  A date for a line of text starts as today. */
  openPanel(panel: Panel) {
    const on = this.on.get();
    if (!on) return;
    if (on.panel === panel) return this.closePanel();
    this.#settle();
    if (this.#row?.id === on.id && panel !== "type") this.#commit("");
    if (panel === "date" && !this.item()) {
      this.setWhen({ starts: clock.get().today, ends: "", timeZone: "" });
    }
    this.#timing = null;
    this.openInPanel.set({});
    const now = this.on.get();
    if (now) this.on.set({ ...now, panel, typing: false });
    this.wanted.set(null);
    this.#closeLists();
  }

  /** Opens the panel for the date of what someone is on, when it's something that can have one. */
  giveDate() {
    const on = this.on.get();
    if (!on || on.paper.onlyWords || this.#isPicture(on)) return;
    const item = this.item(on);
    if (on.paper.rules && !item?.habit) return;
    if (!item?.space) this.openPanel("date");
  }

  /** Opens a panel for an item nobody is typing in, such as its icon from its mark. */
  openFor(at: At, panel: Panel) {
    if (this.#household.isArchived(at.id)) return this.sayWhyNot(at.id);
    if (this.on.get()?.id !== at.id) {
      this.#leave(at.id);
      const text = this.#storedAt(at);
      this.#nameBefore = text;
      this.on.set({ ...at, text, from: text.length, to: text.length, typing: false, panel: null });
    }
    this.openPanel(panel);
  }

  /** Makes a space, whose page opens waiting for its name. */
  addSpace() {
    this.stop();
    if (this.#newSpace && this.pictures.coming.areFor(this.#newSpace.id)) this.#makeSpace();
    else this.#dropNewSpace();
    const space = startSpace(this.#view);
    this.#newSpace = space;
    this.#showDrafts();
    this.#waitingFor = { pageId: space.id, goes: (paper) => this.goToRow(paper, null, 0) };
    this.#places.goTo([{ id: space.id, way: "place" }]);
  }

  /** Gives a space another colour, for everyone who sees it. */
  setSpaceColour(spaceId: string, colour: SpaceColour) {
    if (this.#view.item(spaceId)?.space?.colour === colour) return;
    this.#undo.make(change({ case: "spaceSetColour", value: { spaceId, colour } }));
  }

  /** Gives a habit another colour. */
  setHabitColour(itemId: string, colour: SpaceColour) {
    if (this.#view.item(itemId)?.habit?.colour === colour) return;
    this.#undo.make(changeHabitColour(itemId, colour));
  }

  /** Has someone do a habit they deleted again, at the end of the others. */
  startHabitAgain(itemId: string) {
    const { habits } = this.#view;
    if (!habits) return;
    const rows = this.#rowsIn(habits.id);
    this.#undo.make(...startHabitAgain(itemId, { id: habits.id, rows }));
  }

  /** Gives a space an icon, or none, for everyone who sees it. */
  setSpaceIcon(spaceId: string, icon: ItemIcon | null) {
    const picked = icon ?? "";
    if (this.#view.item(spaceId)?.icon === picked) return;
    this.#undo.make(changeIcon(spaceId, picked));
  }

  /** Shares a space with everyone, or while it holds nothing, makes it private again. Null when it
   *  can't be, which it says. */
  setSpaceShared(spaceId: string, shared: boolean): Done | null {
    return this.#undo.make(change({ case: "spaceSetShared", value: { spaceId, shared } }));
  }

  /** Shows a space's done tasks on its page, or hides them, for everyone who sees it. */
  setSpaceShowDone(spaceId: string, showDone: boolean) {
    for (const paper of this.#papers) {
      if (paper.id === spaceId) paper.lookAtDone(this.#view, false);
    }
    this.#undo.make(change({ case: "spaceSetShowDone", value: { spaceId, showDone } }));
  }

  /** Shows the done tasks a space hides on its page to whoever has it open, or hides them again.
   *  Nobody else sees a difference, and nothing is kept. */
  lookAtDone(paper: Paper, looks: boolean) {
    if (!looks) this.stop();
    paper.lookAtDone(this.#view, looks);
  }

  /** Archives a space, or brings it back. Null when it can't be, which it says, or it already is. */
  setSpaceArchived(spaceId: string, archived: boolean): Done | null {
    if (this.#view.item(spaceId)?.space?.archived === archived) return null;
    return this.#undo.make(change({ case: "spaceSetArchived", value: { spaceId, archived } }));
  }

  /** Closes the panel, and goes back to typing if that's what it was opened from. */
  closePanel() {
    const on = this.on.get();
    if (!on?.panel) return;
    this.keepTyped();
    if (!this.#writing && this.#row?.id !== on.id) return this.stop();
    this.on.set({ ...on, panel: null, typing: true });
    this.#keepCaret();
  }

  /** Starts a new row at the end of the page someone is on, as `add` does. On the calendar, that's
   *  on the page of the day it's open at. */
  addTo(pageId: string): void {
    if (pageId === "calendar") {
      const day = calendarAt.get().day ?? clock.get().today;
      const isOpen = this.#places.isShown(day);
      if (!isOpen) this.#addsOn = day;
      this.#places.open(day, "row", undefined, pageId);
      if (isOpen) this.addTo(day);
      return;
    }
    const paper = [...this.#papers].findLast((each) => each.pageId === pageId);
    if (paper) this.add(paper);
    else messages.say("Adding things here isn’t built yet");
  }

  /** Starts something new `at` some minutes into a day, or the one a page shows, and that many
   *  minutes long, for someone to name there. */
  startAt(paper: Paper, at: number, minutes: number, day = paper.day) {
    if (day === null) return;
    this.#startNamed(paper, (spaceId) => addAt(spaceId, { day, at, minutes }));
  }

  /** Starts something new that lasts from a day to another, for someone to name there. */
  startOver(paper: Paper, first: string, last: string) {
    this.#startNamed(paper, (spaceId) => addOver(spaceId, first, last));
  }

  /** Starts a new row at the end of a page, or goes to the empty one there. Where a page lists what's
   *  on a day, it's a task for that day, in the Inbox. */
  add(paper: Paper) {
    if (this.#household.isArchived(paper.id)) return this.sayWhyNot(paper.id);
    if (paper.day !== null) return this.#addForDay(paper, paper.day);
    if (paper.rules) return this.#addBy(paper, ({ atEnd }) => atEnd(this.#view));
    const last = paper.rowsIn(this.#view).at(-1);
    if (last && last.id === this.on.get()?.id && this.#shownLength(last.id) === 0) {
      return this.#keepCaret();
    }
    this.#leave(last?.id ?? null);
    const isInbox = this.#view.item(paper.id)?.space?.kind === SpaceKind.INBOX;
    const document = { id: paper.id, rows: this.#rowsIn(paper.id) };
    this.#startRow(paper, paper.id, addRow(document, isInbox, paper.rowsIn(this.#view)));
  }

  /** Opens the page of a row, or of what someone is on. A line of text opens too, with its first
   *  sentence as the title, and stays text if nothing is written there. On a list of a day, `place`
   *  is the row's there, which tells the date it's for. */
  open(at: At | null = this.on.get(), place?: string) {
    if (!at) return;
    const { id, paper } = at;
    this.#save();
    const row = this.row(at);
    this.stop();
    if (row?.is !== "line" || paper.rules) {
      this.#places.open(id, paper.day === null ? "row" : "listed", place, paper.pageId);
      return;
    }
    if (!this.canWrite(id)) return this.sayWhyNot(id);
    this.#keepAwaited();
    const { id: rowId, changes } = openLine(row.line);
    const { rows: before } = this.#view;
    this.#opened = { id, changes: changes.slice(0, -1) };
    this.#row = { id: rowId, changes: changes.slice(-1) };
    this.#showDrafts();
    this.#openedLines.note(row.line, { before, after: this.#view.rows }, this.#opened.changes);
    this.#places.open(id, "row", undefined, paper.pageId);
    this.#waitingFor = { pageId: id, goes: (opened) => this.goToRow(opened, rowId, 0) };
  }

  /** Opens the page of the row someone is on, and goes on typing there: in its first line, or in a
   *  new one when it has none. */
  goInto() {
    const on = this.on.get();
    if (!on || on.isTitle || this.#isPicture(on)) return;
    const isLine = this.row(on)?.is === "line";
    this.open(on);
    if (isLine) return;
    const opened = [...this.#papers].find((paper) => paper.pageId === on.id);
    if (opened) this.#goToFirst(opened);
    else this.#waitingFor = { pageId: on.id, goes: (paper) => this.#goToFirst(paper) };
  }

  /** Notes that a page is on the screen. When a line was just opened as it, the caret goes there. */
  shown(paper: Paper) {
    this.#papers.add(paper);
    if (paper.pageId === this.#addsOn) {
      this.#addsOn = null;
      return this.add(paper);
    }
    const waiting = this.#waitingFor;
    if (waiting?.pageId !== paper.id) return;
    this.#waitingFor = null;
    waiting.goes(paper);
  }

  /** Notes that someone left a page. One they left with nothing in it is text again, unless a photo
   *  is on its way to it. */
  left(paper: Paper) {
    this.#papers.delete(paper);
    if (this.on.get()?.paper === paper) this.stop();
    const item = this.#view.item(paper.id);
    if (!item || item.space || item.budget || !this.#changedPages.has(item.id)) return;
    whenStill(() => this.#leavePage(item.id));
  }

  /** Ticks a task for an occurrence, or takes its tick away. */
  tick(itemId: string, occurrence: string, ticked: boolean) {
    this.#save();
    this.#make(changeTick(itemId, occurrence, ticked, clock.get().today));
  }

  /** Makes changes as one thing someone did, which can be taken back. Null when they can't be made,
   *  which it says, or there's nothing to change. */
  make(...changes: ChangeValue[]): Done | null {
    let done: Done | null = null;
    this.#withOpened(changes, (all) => {
      done = this.#undo.make(...all);
      return done !== null;
    });
    return done;
  }

  /** Takes back one thing someone did, or the last one, what they typed included. */
  takeBack(done?: Done) {
    if (done || !this.#emptyNewRow()) this.#takeBackStored(done);
    this.timesTakenBack.set(this.timesTakenBack.get() + 1);
  }

  /** The last thing someone did to a row, or null when none of it can be taken back. */
  lastDoneTo(id: string): Done | null {
    return this.#undo.lastDoneTo(id);
  }

  #takeBackStored(done?: Done) {
    this.#saveWords();
    const before = this.on.get();
    const rows = before ? this.#rowsIn(before.parentId) : [];
    this.#typesOn = before?.typing === true;
    this.#madeBack = [];
    this.#undo.takeBack(done);
    this.#typesOn = false;
    this.#saveWords();
    for (const id of this.#openedLines.ids) this.#leaveAsLine(id);
    const on = this.on.get();
    if (on && this.#row?.id !== on.id) this.#goOnAs(on.id);
    if (before && !this.on.get()) this.#goOnInPlaceOf(before, rows);
  }

  #leaveAsLine(id: string) {
    const { rows } = this.#sync.state;
    if (!rows.item.has(id) || this.#household.isArchived(id)) return;
    const was = this.#openedLines.lineOf(id, rows);
    if (!was) {
      if (this.#isOpen(id)) this.#changedPages.add(id);
      return this.#leavePage(id);
    }
    if (this.pictures.coming.areFor(id)) {
      this.#changedPages.add(id);
      return;
    }
    if (this.#isOpen(id)) {
      this.#keepAwaited();
      this.#opened = { id, changes: openLine(was.line).changes.slice(0, -1) };
      this.#showDrafts();
    }
    const writing = this.#writing?.id === id ? this.#writing : null;
    this.#household.act(() => writing?.leave());
    this.#household.make(...was.changes);
    if (writing) this.#writing = this.#write(id);
  }

  #leavePage(id: string) {
    const item = this.#view.item(id);
    if (!item || this.#stays(id) || this.on.get()?.id === id) return;
    this.#changedPages.delete(id);
    if (item.habit) return this.#dropNameless(id);
    const rows = this.#rowsIn(item.parentId);
    if (!rows.some((row) => row.id === id)) return;
    const { changes } = this.#openedLines.lineOf(id, this.#view.rows) ?? {};
    this.#follow(...(changes ?? leaveRow(rows, id, new Set(), this.#holds(id))));
  }

  #emptyNewRow(): boolean {
    if (!this.#hasWordsInNewRow()) return false;
    this.#say("", 0);
    if (this.on.get()?.typing) this.#keepCaret();
    this.#lookForLists();
    return true;
  }

  #hasWordsInNewRow(): boolean {
    const on = this.on.get();
    return on !== null && this.#isDraft(on.id) && on.text !== "";
  }

  #waitingFor: { pageId: string; goes: (paper: Paper) => void } | null = null;

  #goToFirst(paper: Paper) {
    const first = paper
      .rows(this.#view)
      .find(({ row: { id }, parentId }) =>
        this.#takesWords({ paper, id, parentId, isTitle: false }),
      );
    if (first) this.goToRow(paper, first.row.id, 0);
    else this.add(paper);
  }

  #addBy(paper: Paper, start: (rules: ListRules) => Written | null) {
    const on = this.on.get();
    if (on?.paper === paper && this.#isDraft(on.id) && on.text === "") return this.#keepCaret();
    const isOnline = this.#household.connection.online.get();
    if (!isOnline && !paper.rules?.changesOffline) return messages.say(offlineBudgetWords);
    this.#leave(null);
    this.on.set(null);
    const added = paper.rules && start(paper.rules);
    if (added) this.#startRow(paper, paper.id, added);
  }

  get #view(): HouseholdView {
    return this.#household.view.get();
  }

  #rowsIn(itemId: string): readonly DocumentRow[] {
    return this.#view.rowsIn(itemId);
  }

  #holds(itemId: string) {
    const holds = holdsOf(this.#view.rows, itemId);
    return { ...holds, rows: holds.rows || this.pictures.coming.areFor(itemId) };
  }

  #isDraft(id: string): boolean {
    return this.#row?.id === id;
  }

  #isWriting(id: string): boolean {
    return this.#writing?.id === id || this.#isDraft(id);
  }

  #isOpen(id: string): boolean {
    return this.#places.place.get().trail.some((step) => step.id === id);
  }

  #stays(id: string): boolean {
    return this.#isOpen(id) || this.pictures.coming.areFor(id);
  }

  #storedAt({ id }: At, { rows } = this.#view): string {
    return rows.item.get(id)?.title ?? rows.line.get(id)?.text ?? "";
  }

  #storedPlace(on: On, at: number): number {
    return this.item(on)
      ? Array.from(on.text.slice(0, at)).length
      : storedCaret(this.piecesOn(on), at);
  }

  #shownLength(id: string): number {
    const on = this.on.get();
    return on?.id === id ? shownIn(this.piecesOn(on)).length : -1;
  }

  #now(on: On): On {
    return this.on.get() ?? on;
  }

  #write(id: string): Writing | WritingInDraft | null {
    if (this.isNewSpace(id)) {
      const text = this.#newSpace?.name ?? "";
      return new WritingInDraft({ id, text, isItem: true }, (does) => this.#changeNewSpace(does));
    }
    if (this.#opened?.id === id) {
      const text = this.#view.item(id)?.title ?? "";
      return new WritingInDraft({ id, text, isItem: true }, () => false);
    }
    if (!this.#household.isDrafted(id)) return this.#household.act(() => this.#sync.write(id));
    const { item, line } = this.#view.rows;
    const text = item.get(id)?.title ?? line.get(id)?.text;
    if (text === undefined || !this.canWrite(id)) return null;
    const draftId = this.#view.draft?.id;
    return new WritingInDraft(
      { id, text, isItem: item.has(id) },
      (change) => this.#view.draft?.id === draftId && this.#household.make(change),
    );
  }

  #keepCaret() {
    const on = this.on.get();
    if (on) this.wanted.set({ id: on.id, from: on.from, to: on.to });
  }

  #startNamed(paper: Paper, start: (spaceId: string) => Written) {
    const { inbox } = this.#view;
    if (!inbox) return;
    this.stop();
    const made = start(inbox.id);
    this.#madeAtHours.add(made.id);
    this.#startRow(paper, inbox.id, made);
  }

  #addForDay(paper: Paper, day: string) {
    const on = this.on.get();
    if (on?.paper === paper && this.#isDraft(on.id)) return this.#keepCaret();
    const { inbox } = this.#view;
    if (!inbox) return;
    this.#leave(null);
    this.#startRow(paper, inbox.id, addTaskOn({ id: inbox.id, rows: this.#rowsIn(inbox.id) }, day));
  }

  #save() {
    const on = this.on.get();
    if (on && this.#isDraft(on.id)) this.#commit(on.text);
    this.#saveWords();
    if (this.#newSpace?.name.trim()) this.#makeSpace();
  }

  #saveWords() {
    const on = this.on.get();
    if (on && this.#hasWordsInNewRow()) this.#commit(on.text);
    this.#household.act(() => this.#writing?.save());
    this.keepTyped();
  }

  #settle() {
    const isOfBudget = this.on.get()?.paper.rules || this.item()?.budget;
    if (!isOfBudget) return;
    this.#save();
    const on = this.on.get();
    const item = this.item();
    if (!on || !item?.budget) return;
    const changes = this.#splitting(item, false);
    if (changes.length > 0 && this.#follow(...changes)) this.#goOnAs(on.id);
  }

  #splitting(item: Item, isNew: boolean): ChangeValue[] {
    const typed = titleAndAmount(item.title, this.#view.rows.household?.currency ?? "");
    return leaveBudgetItem(item, typed, isNew);
  }

  #make(...changes: ChangeValue[]): boolean {
    return changes.length === 0 || this.make(...changes) !== null;
  }

  #follow(...changes: ChangeValue[]): boolean {
    return this.#withOpened(changes, (all) => this.#undo.follow(...all));
  }

  #withOpened(changes: ChangeValue[], make: (all: ChangeValue[]) => boolean): boolean {
    if (changes.length === 0) return true;
    const spaceId = this.#newSpace?.id;
    const goesInNew = spaceId && changes.some((change) => buildsOn(change, new Set([spaceId])));
    if (goesInNew) {
      this.#isMakingSpace = true;
      const isMade = this.#makeSpace();
      this.#isMakingSpace = false;
      if (!isMade) return false;
    }
    const opened = this.#opened;
    const all = opened && changes.some((change) => buildsOn(change, new Set([opened.id])));
    if (opened && all) this.#opened = null;
    const made = make([...(opened && all ? opened.changes : []), ...changes]);
    if (opened && all && !made) this.#opened = opened;
    if (opened && all && made && this.#writing?.id === opened.id) {
      this.#writing = this.#write(opened.id);
    }
    const on = this.on.get();
    if (made && on) this.#changedPages.add(on.paper.id);
    this.#showDrafts();
    return made;
  }

  #makeOrKeep(...changes: ChangeValue[]): boolean {
    const [first] = changes;
    if (first && changes.length === 1 && this.#changeNewSpace(first)) return true;
    if (this.#changeNewRow(changes)) return true;
    return this.#household.make(...changes);
  }

  #canMakeBack(changes: readonly ChangeValue[], now: HouseholdView): boolean {
    const shares = changes.find((each) => each.case === "spaceSetShared");
    if (shares) {
      const { spaceId } = shares.value;
      const empty = this.#emptyRowIn([spaceId]);
      if (holdsOf(now.rows, spaceId, new Set(empty === null ? [] : [empty])).rows) {
        const name = named(spaceName(now, spaceId));
        messages.say(`${name} has something in it, so Undo can’t change who sees it`);
        return false;
      }
    }
    return this.#household.canMake(changes, now);
  }

  #makeBack(...changes: ChangeValue[]): boolean {
    if (!this.#canMakeBack(changes, this.#view)) return false;
    const shares = changes.find((each) => each.case === "spaceSetShared");
    if (shares) this.#leaveEmptyRowIn([shares.value.spaceId]);
    const archives = changes.find((each) => each.case === "spaceSetArchived");
    if (archives) this.#stopIn(archives.value.spaceId);
    const made = this.#makeOrKeep(...changes);
    if (made) this.#madeBack = [...this.#madeBack, ...changes];
    if (made && archives) this.#sayIfArchived(archives.value.spaceId);
    return made;
  }

  #stopIn(spaceId: string) {
    const { item, line } = this.#view.rows;
    const { id = "" } = this.on.get() ?? {};
    if ((item.get(id) ?? line.get(id))?.spaceId === spaceId) this.stop();
  }

  #sayIfArchived(spaceId: string) {
    if (!this.#household.isArchived(spaceId)) return messages.dropAbout(spaceId);
    const words = archivedWords(this.#household, spaceId);
    const bringBack = () => this.setSpaceArchived(spaceId, false);
    messages.sayAbout(spaceId, words, { title: "Bring back", go: bringBack });
  }

  #emptyRowIn(ids: readonly string[]): string | null {
    const on = this.on.get();
    const isNewRow = on && (this.#isDraft(on.id) || this.#made.has(on.id));
    return isNewRow && ids.includes(on.parentId) && on.text === "" ? on.id : null;
  }

  #leaveEmptyRowIn(ids: readonly string[]): boolean {
    if (this.#emptyRowIn(ids) === null) return false;
    this.stop();
    return true;
  }

  #changeNewSpace(does: ChangeValue): boolean {
    const space = this.#newSpace && changedSpace(this.#newSpace, does);
    if (!space) return false;
    if (does.case === "spaceSetShared" && !this.#household.connection.online.get()) return false;
    this.#newSpace = space;
    this.#showDrafts();
    return true;
  }

  #dropNewSpace() {
    const space = this.#newSpace;
    if (!space) return;
    this.#newSpace = null;
    this.#undo.forgetAbout(space.id);
    this.#showDrafts();
  }

  #makeSpace(): boolean {
    const space = this.#newSpace;
    if (!space) return true;
    const online = this.#household.connection.online.get();
    this.#newSpace = null;
    const kept = { ...space, shared: space.shared && online };
    const made = this.#household.make(...makeSpace(kept, true));
    if (!made) this.#newSpace = space;
    else if (space.shared && !online) this.#household.saySharingWaits();
    if (made && this.#writing?.id === space.id) this.#writing = this.#write(space.id);
    this.#showDrafts();
    return made;
  }

  #moveInOrOut(move: (on: On) => boolean) {
    if (!this.on.get()?.paper.rules) this.#moveOn(move);
  }

  #moveOn(move: (on: On) => boolean) {
    const on = this.on.get();
    if (!on || on.paper.day !== null) return;
    this.#save();
    if (!move(on)) return;
    on.paper.noteTyped(on.id);
    if (on.typing) this.#keepCaret();
  }

  #isPicture(at: At): boolean {
    const row = this.row(at);
    return row?.is === "line" && row.line.kind === LineKind.PICTURE;
  }

  #leaveToPicture(on: On) {
    if (this.#isDraft(on.id)) this.#dropNewRow();
    this.#household.act(() => this.#writing?.leave());
    this.#writing = null;
    this.on.set(null);
    this.#closeLists();
  }

  #isAsTyped({ at, after, hasNoMore }: Typed<At>, now: HouseholdView): boolean {
    const on = this.on.get();
    const stored = this.#storedAt(at, now);
    const isAsNow = stored === this.#storedAt(at);
    const says = on?.id === at.id && isAsNow ? on.text : stored;
    if (hasNoMore && !hasNoMore(now.rows)) return false;
    return now.rows.item.has(at.id) ? says.trim() === after.trim() : says === after;
  }

  #goesOnIn({ id, paper }: At): boolean {
    return this.on.get()?.id === id || (this.#typesOn && this.#papers.has(paper));
  }

  #puttingBack({ at, before }: Typed<At>, now: HouseholdView): ChangeValue | null {
    const goesOn = this.#goesOnIn(at);
    const isWritten = this.on.get()?.id === at.id && this.#isWriting(at.id);
    if (!isWritten && !this.canWrite(at.id)) {
      this.sayWhyNot(at.id);
      return null;
    }
    const problem = goesOn ? null : nameProblem(now.rows, at.id, before ?? "");
    if (problem !== null) {
      this.#household.sayRefused(problem);
      return null;
    }
    if (before === null && !goesOn) return change({ case: "delete", value: { id: at.id } });
    const text = before ?? "";
    return now.item(at.id)
      ? change({ case: "itemSetTitle", value: { itemId: at.id, title: text } })
      : change({ case: "lineSetText", value: { lineId: at.id, text } });
  }

  #putBack(typed: Typed<At>): boolean {
    const { at: typedAt, before, from, to } = typed;
    const now = this.on.get();
    const isShown = this.#papers.has(typedAt.paper);
    const at =
      now?.id === typedAt.id && !isShown
        ? { ...typedAt, paper: now.paper, isTitle: now.isTitle }
        : typedAt;
    if (this.#goesOnIn(typedAt)) {
      const { item, line } = this.#view.rows;
      const { parentId } = item.get(at.id) ?? line.get(at.id) ?? at;
      if (!this.enter({ ...at, parentId }, from, to)) return false;
      if (before === null) this.#nameBefore = "";
      const text = before ?? "";
      this.#sayQuietly(text, to);
      this.on.set({
        ...this.#now({ ...at, text, from, to, typing: true, panel: null }),
        from,
      });
      this.#household.act(() => this.#writing?.save());
      this.#keepCaret();
      return true;
    }
    const puts = this.#puttingBack(typed, this.#view);
    if (!puts) return false;
    if (puts.case === "delete") return this.#household.make(puts);
    return this.#withOpened([puts], (all) => this.#household.make(...all));
  }

  #showDrafts() {
    const changes = [
      ...(this.#newSpace ? makeSpace(this.#newSpace) : []),
      ...(this.#opened?.changes ?? []),
      ...(this.#row?.changes ?? []),
      ...this.#typing,
    ];
    this.#household.showTyped(changes.length > 0 ? changes : null);
    this.#lookForDone();
  }

  #say(text: string, caret: number) {
    const on = this.on.get();
    if (!on) return;
    const isDraft = this.#isDraft(on.id);
    this.#sayQuietly(text, caret);
    if (!isDraft) this.#noteTyped(on, on.text, text);
  }

  #noteTyped({ paper, id, parentId, isTitle, from, to }: On, before: string | null, after: string) {
    const made = before === null ? hasOnlyWhatTheyGave([id], this.#view.rows) : null;
    this.#undo.typed({
      at: { paper, id, parentId, isTitle },
      ...{ before, after, from, to },
      ...(made ? { hasNoMore: made } : {}),
    });
  }

  #sayQuietly(text: string, caret: number) {
    const on = this.on.get();
    if (!on) return;
    if (this.#opened?.id === on.id && text !== on.text) this.#keepOpened();
    if (this.#row?.id === on.id) {
      if (text === "" || slashWord(text) !== null) {
        this.#row = { ...this.#row, changes: withWords(this.#row, text) };
        this.on.set({ ...on, text, from: caret, to: caret });
        this.#showDrafts();
        return;
      }
      this.on.set({ ...on, text, from: caret, to: caret });
      this.#commit(text);
    } else {
      this.on.set({ ...on, text, from: caret, to: caret });
    }
    const now = this.#now(on);
    this.#writing?.type(text, this.#storedPlace(now, caret));
    now.paper.noteTyped(now.id);
    this.#changedPages.add(now.paper.id);
  }

  #keepOpened() {
    const opened = this.#opened;
    if (!opened) return;
    this.#opened = null;
    if (this.#household.make(...opened.changes)) {
      this.#changedPages.add(opened.id);
      if (this.on.get()?.id === opened.id) this.#writing = this.#write(opened.id);
    } else this.#opened = opened;
    this.#showDrafts();
  }

  #keepAwaited() {
    if (this.#opened && this.pictures.coming.areFor(this.#opened.id)) this.#keepOpened();
  }

  #dropOpened() {
    const opened = this.#opened;
    if (!opened) return;
    this.#opened = null;
    this.#showDrafts();
    if (this.on.get()?.id === opened.id) this.#goOnAs(opened.id);
  }

  #commit(text: string) {
    const on = this.on.get();
    const draft = this.#row;
    if (!draft) return;
    const changes = withWords(draft, text);
    this.#row = null;
    if (!this.#withOpened(changes, (all) => this.#household.make(...all))) return;
    this.#made.add(draft.id);
    this.#writing = this.#write(draft.id);
    if (on && text !== "") this.#noteTyped({ ...on, from: 0, to: 0 }, null, text);
  }

  #startTyped(on: On, { text, caret }: { text: string; caret: number }) {
    const row = this.row(on);
    if (row?.is !== "line" || row.line.kind !== LineKind.TEXT) return null;
    const start = typedStart(text);
    if (!start || (start.kind === "task" && on.paper.onlyWords)) return null;
    const typed = plainText(text).length - plainText(start.text).length;
    return caret === typed && text !== on.text ? start : null;
  }

  #goOnWith(on: On, { id, changes }: { id: string; changes: readonly ChangeValue[] }) {
    const writing = this.#writing;
    this.#becomes = id === on.id ? null : id;
    const isMade = this.#make(...changes);
    if (isMade) {
      if (id !== on.id) this.#household.act(() => writing?.leave());
      if (this.#made.has(on.id)) this.#made.add(id);
      this.#goOnAs(id);
    }
    this.#becomes = null;
    return isMade;
  }

  #goOnAs(id: string) {
    const on = this.on.get();
    if (!on) return;
    const { item, line } = this.#view.rows;
    const isGone = !item.has(id) && (!line.has(id) || on.paper.day !== null);
    if (isGone) return this.stop();
    if (id !== on.id) on.paper.noteTyped(id);
    if (this.#writing) this.#writing = this.#write(id);
    const stored = this.#storedAt({ ...on, id });
    const isItem = item.has(id);
    const before = shownIn(piecesOf(on.text, this.nameOf));
    const text =
      isItem && [on.text, before].some((words) => words.trim() === stored) ? before : stored;
    const length = isItem ? text.length : shownIn(piecesOf(text, this.nameOf)).length;
    const [from, to] = [on.from, on.to].map((place) => Math.min(place, length)) as [number, number];
    this.on.set({ ...on, id, text, from, to });
    if (on.typing) this.#keepCaret();
    this.#lookForLists();
  }

  #goOnInPlaceOf({ paper, id, isTitle, ...on }: On, before: readonly DocumentRow[]) {
    const { item, line } = this.#view.rows;
    const hasGone = !item.has(id) && !line.has(id);
    const back = this.#rowsIn(on.parentId).find((row) => isBroughtBackBy(this.#madeBack, row.id));
    if (hasGone && !isTitle && back) {
      const at = { paper, id: back.id, parentId: on.parentId, isTitle };
      return this.goTo(at, this.#lengthAt(at));
    }
    const moved = placeMovedTo(id, this.#madeBack);
    const parentId = moved?.parentId ?? on.parentId;
    if (!hasGone || isTitle || paper.rules || paper.day !== null || !item.has(parentId)) return;
    if (this.#household.isArchived(parentId)) return;
    const rows = this.#rowsIn(parentId);
    const isThere = (row: DocumentRow) => rows.some((other) => other.id === row.id);
    const at = before.findIndex((row) => row.id === id);
    const above = moved
      ? rows.findLast((row) => row.position < moved.position)
      : before.slice(0, Math.max(0, at)).findLast(isThere);
    const madeId = newId();
    const { position, changes } = placeAfter(parentId, rows, madeId, above?.id ?? null);
    const kind = kindTurnedInto(id, this.#madeBack) ?? LineKind.TEXT;
    const made = draftOf({ id: madeId, parentId, position, kind });
    paper.noteTyped(madeId);
    this.#startRow(paper, parentId, { id: madeId, changes: [...changes, made] });
  }

  #turnNewRow(on: On, kind: RowKind) {
    const row = this.row(on);
    const isKind = row?.is === "line" ? row.line.kind === kind : kind === "task";
    if (!isKind) this.#undo.make(turnsInto(on.id, kind));
    this.#goOnInNewRow();
  }

  #goOnInNewRow() {
    const on = this.on.get();
    if (!on) return;
    this.on.set({ ...on, panel: null, typing: true });
    this.#keepCaret();
    this.#lookForLists();
  }

  #changeNewRow(changes: readonly ChangeValue[]): boolean {
    const row = this.#row;
    const before = row && startOf(row);
    if (!row || !before) return false;
    const kind = kindTurnedInto(row.id, changes);
    const place = placeMovedTo(row.id, changes);
    if (kind === null && place === null) return false;
    const others = changes.filter((each) => !idsChangedBy(each).includes(row.id));
    if (others.length > 0 && !this.#household.make(...others)) return false;
    const made = draftOf({ ...before, ...place, kind: kind ?? before.kind });
    this.#row = { ...row, changes: [...row.changes.slice(0, -1), made] };
    this.#showDrafts();
    if (this.on.get()?.typing) this.#keepCaret();
    return true;
  }

  #dropNewRow() {
    const row = this.#row;
    if (!row) return;
    this.#row = null;
    this.#undo.forgetAbout(row.id);
    this.#showDrafts();
  }

  #forgetWordless(id: string): boolean {
    const isWordless = this.#made.has(id) && !this.#undo.hasWordsFor(id);
    if (isWordless) this.#undo.forgetAbout(id);
    return isWordless;
  }

  #startRow(
    paper: Paper,
    parentId: string,
    { id, changes }: { id: string; changes: ChangeValue[] },
  ) {
    if (changes.length > 0) {
      this.#row = { id, changes };
      this.#showDrafts();
    }
    this.#justAdded = id;
    this.goTo({ paper, id, parentId, isTitle: false }, 0);
  }

  #rowOrTitle(): DocumentRow | null {
    this.#save();
    const item = this.item();
    if (item) return { is: "item", id: item.id, position: item.position, item };
    return this.row();
  }

  #lookForDone() {
    const isTyping = this.#typing.length > 0 || this.#hasWordsInNewRow();
    this.canTakeBack.set(this.#undo.canTakeBack.get() || isTyping);
  }

  #lookForLists() {
    this.#lookForSlash();
    this.#lookForLinks();
  }

  #closeLists() {
    this.slash.set(null);
    this.linking.set(null);
    this.#wordsToLink = null;
    this.#lineToLink = null;
  }

  #linkLine(since: number) {
    const on = this.on.get();
    if (!on || on.paper.rules) return;
    const words = withoutAt(shownIn(this.piecesOn(on)).trim());
    if (words !== "" && this.#called(words, on).length === 0) {
      this.closePanel();
      return messages.say(`Nothing is called ${named(words)}`);
    }
    this.#undo.together(() => {
      this.turn(LineKind.TEXT);
      this.closePanel();
      if (words === "" && this.row()?.is === "line") this.#say("@", 1);
    });
    const now = this.on.get();
    if (!now || this.row(now)?.is !== "line") return;
    const end = this.#shownLength(now.id);
    this.on.set({ ...now, from: end, to: end });
    this.#lineToLink = { id: now.id, since };
    this.#keepCaret();
    this.#lookForLists();
  }

  #called(words: string, on: On): Item[] {
    const page = this.#view.item(on.parentId);
    const others = [...this.#view.rows.item.values()].filter(({ id }) => id !== on.id);
    return page ? linkChoices(others, words, page, mostToLink) : [];
  }

  #lookForLinks() {
    const on = this.on.get();
    const mayLink = this.row(on)?.is === "line" && !on?.panel && !on?.paper.rules;
    const asked = on && mayLink ? this.#askedToLink(on) : null;
    if (!on || !asked) return this.linking.set(null);
    const choices = this.#called(asked.typed, on);
    if (choices.length === 0) {
      if (!on.text.startsWith("@")) this.#lineToLink = null;
      return this.linking.set(null);
    }
    const [before, { from, to, takesLine }] = [this.linking.get(), asked];
    const found = choices.map(({ id, title }) => ({ id, name: title }));
    const isSame = before?.choices.map(({ id }) => id).join() === found.map(({ id }) => id).join();
    const lit = isSame && before ? before.lit : 0;
    this.linking.set({ choices: found, from, to, takesLine, lit });
  }

  #askedToLink(on: On): { typed: string; from: number; to: number; takesLine: boolean } | null {
    const pieces = this.piecesOn(on);
    const line = this.#askedForLine(on, pieces);
    if (line !== null) {
      return { typed: line, from: 0, to: shownIn(pieces).length, takesLine: true };
    }
    const words = this.#wordsToLink;
    if (words && words.from === on.from && words.to === on.to) {
      return { typed: shownIn(pieces).slice(on.from, on.to), ...words, takesLine: false };
    }
    this.#wordsToLink = null;
    const typed = on.from === on.to ? linkTyped(pieces, on.to) : null;
    if (typed?.from !== this.#linkLeftAt) this.#linkLeftAt = null;
    return typed && this.#linkLeftAt === null ? { ...typed, to: on.to, takesLine: false } : null;
  }

  #askedForLine(on: On, pieces: readonly Piece[]): string | null {
    const words = shownIn(pieces).trim();
    const goesOn = this.#lineToLink?.id === on.id && on.from === on.to && words !== "";
    if (!goesOn) this.#lineToLink = null;
    return goesOn ? withoutAt(words) : null;
  }

  #lookForSlash() {
    const on = this.on.get();
    const row = this.row(on);
    const isText = row?.is === "line" && row.line.kind === LineKind.TEXT;
    const { rules = null, onlyWords = false, day = null } = on?.paper ?? {};
    const isTask = row?.is === "item" && row.item.task && day === null;
    const isAsked = on && !rules && (isText || isTask) && !on.panel;
    const word = isAsked ? slashWord(on.text) : null;
    if (word === null) this.#slashLeft = false;
    const isShown = word !== null && !this.#slashLeft && (isText || this.#becomesLine(row));
    const choices = isShown ? slashChoices(word, isTask, onlyWords) : [];
    if (choices.length === 0) return this.slash.set(null);
    const before = this.slash.get();
    const lit = before && before.choices.length === choices.length ? before.lit : 0;
    this.slash.set({ choices, lit });
  }

  #becomesLine(row: DocumentRow | null): boolean {
    return row?.is === "item" && turnsIntoText({ ...row.item, task: false }, this.#holds(row.id));
  }

  #return(on: On) {
    if (on.isTitle) return this.#returnInTitle(on);
    if (on.paper.day !== null) {
      const isTask = this.item(on)?.task ?? false;
      if (on.text === "" || !isTask || this.#madeAtHours.has(on.id)) return this.stop();
      return this.#addForDay(on.paper, on.paper.day);
    }
    const row = this.row(on);
    if (!row) return;
    if (on.paper.rules) return this.#returnBy(on, on.paper);
    const pieces = this.piecesOn(on);
    const words = shownIn(pieces);
    const isInside = on.parentId !== on.paper.id;
    const isPicture = this.#isPicture(on);
    if (words === "" && !isPicture) {
      if (isInside) return this.#isDraft(on.id) ? this.#takeDraftOut(on) : this.takeOut();
      const isPlain = row.is === "line" && row.line.kind === LineKind.TEXT;
      if (!isPlain) return this.turn(LineKind.TEXT);
    }
    if (words !== "" && on.to === 0 && !isPicture) return this.#addAbove(on, row);
    const parts = partedAt(pieces, on.from, on.to);
    const rest = this.item(on) ? textOf(on.text.slice(on.to).trimStart()) : parts.after;
    const kept = this.item(on) ? on.text.slice(0, on.from).trimEnd() : parts.before;
    if (this.#isDraft(on.id)) this.#save();
    this.#undo.together(() => {
      if (kept !== on.text) this.#say(kept, on.from);
      this.#save();
      const added = newRow(on.parentId, this.#rowsIn(on.parentId), on.id, rest);
      this.#passOn(on, added, rest !== "");
    });
  }

  #returnBy(on: On, paper: Paper) {
    if (shownIn(this.piecesOn(on)).trim() === "") return this.#takeAway(on);
    this.#save();
    this.#addBy(paper, ({ after }) => after(this.#view, on.id));
  }

  #takeAway(on: On) {
    if (!this.#isDraft(on.id) && this.#holdsMore(on.id)) return this.deleteOn(on);
    this.#dropRow(on);
    this.wanted.set(null);
  }

  #holdsMore(id: string): boolean {
    const item = this.#view.item(id);
    const { rows } = this.#holds(id);
    const wasDone = item?.habit !== undefined && this.#view.ticksOf(id).length > 0;
    return item !== undefined && (rows || wasDone || (item.budget?.amount ?? 0n) !== 0n);
  }

  #backspaceBy(on: On, isRepeated: boolean): boolean {
    if (on.text !== "") return true;
    if (isRepeated && this.#holdsMore(on.id)) return true;
    const above = on.paper.above(this.#view, on.id);
    this.#takeAway(on);
    if (on.paper.rules?.typesOnlyNew || !above || !this.canWrite(above.id)) return true;
    const at = { paper: on.paper, ...above, isTitle: false };
    this.goTo(at, this.#lengthAt(at));
    return true;
  }

  #returnInTitle(on: On) {
    const isSpace = this.item(on)?.space !== undefined;
    const rest = isSpace ? "" : on.text.slice(on.to).trimStart();
    const [first] = on.paper.rowsIn(this.#view);
    if (rest === "" && first?.is === "line" && holdsWords(first.line) && first.line.text === "") {
      return this.goTo({ paper: on.paper, id: first.id, parentId: on.paper.id, isTitle: false }, 0);
    }
    this.#undo.together(() => {
      if (rest !== "") this.#say(on.text.slice(0, on.from).trimEnd(), on.from);
      this.#save();
      const added = newRow(on.paper.id, this.#rowsIn(on.paper.id), null, textOf(rest));
      this.#passOn(on, added, rest !== "");
    });
  }

  #passOn(on: On, added: { id: string; changes: ChangeValue[] }, hasWords: boolean) {
    const parentId = on.isTitle ? on.paper.id : on.parentId;
    this.#household.act(() => this.#writing?.leave());
    this.#writing = null;
    this.on.set(null);
    on.paper.noteTyped(added.id);
    if (!hasWords) return this.#startRow(on.paper, parentId, added);
    if (!this.#make(...added.changes)) return;
    this.#made.add(added.id);
    this.goTo({ paper: on.paper, id: added.id, parentId, isTitle: false }, 0);
  }

  #addAbove(on: On, row: DocumentRow) {
    this.#save();
    const rows = this.#rowsIn(on.parentId);
    const above = rows[rows.findIndex(({ id }) => id === on.id) - 1] ?? null;
    const { id, changes } = newRow(on.parentId, rows, above?.id ?? null, "");
    const last = changes.at(-1);
    if (last?.case !== "lineCreate" && last?.case !== "itemCreate") return;
    const { position } = last.value;
    const kind = row.is === "line" ? (row.line.kind as RowKind) : LineKind.TEXT;
    const isList = kind === LineKind.BULLET || kind === LineKind.NUMBER;
    const place = { id, parentId: on.parentId, position };
    const made = draftOf({ ...place, kind: isList ? kind : LineKind.TEXT });
    if (this.#make(...changes.slice(0, -1), made)) this.#made.add(id);
    this.#keepCaret();
  }

  #takeDraftOut(on: On) {
    const outer = this.#view.item(on.parentId)?.parentId;
    if (outer === undefined) return;
    const after = newRow(outer, this.#rowsIn(outer), on.parentId, "");
    const start = startOf(after);
    if (!start) return;
    const { parentId, position, kind } = start;
    this.#undo.make(
      ...after.changes.slice(0, -1),
      change({ case: "move", value: { id: on.id, parentId, position } }),
      turnsInto(on.id, kind),
    );
    this.#goOnInNewRow();
  }

  #backspace(on: On, isRepeated: boolean): boolean {
    if (on.paper.day !== null) {
      if (on.text === "" && !isRepeated) this.stop();
      return on.text === "";
    }
    const row = this.row(on);
    if (!row) return false;
    if (on.paper.rules) return this.#backspaceBy(on, isRepeated);
    if (this.#isPicture(on)) return true;
    const isEmpty = on.text === "";
    const isPlain = row.is === "line" && row.line.kind === LineKind.TEXT;
    if (!isPlain) {
      if (on.parentId !== on.paper.id) {
        if (this.#isDraft(on.id)) this.#takeDraftOut(on);
        else this.takeOut();
        return true;
      }
      const { rows } = this.#holds(on.id);
      const isHeld = rows || (row.is === "item" && row.item.when !== undefined);
      if (row.is === "item" && isHeld) {
        if (isEmpty && !isRepeated) this.deleteOn(on);
        return true;
      }
      this.turn(LineKind.TEXT);
      return true;
    }
    if (isRepeated && !isEmpty) return false;
    return this.#joinAbove(on, isEmpty);
  }

  #joinAbove(on: On, isEmpty: boolean): boolean {
    const { paper } = on;
    const above = paper.above(this.#view, on.id);
    if (!above) {
      if (!isEmpty || !this.item({ ...on, id: paper.id })) return false;
      this.#dropRow(on);
      const page = this.#view.item(paper.id);
      if (!page || (page.space && page.space.kind !== SpaceKind.ORDINARY)) this.stop();
      else {
        const title = { paper, id: paper.id, parentId: page.parentId, isTitle: true };
        this.goTo(title, page.title.length);
      }
      return true;
    }
    const at = { paper, id: above.id, parentId: above.parentId, isTitle: false };
    const canWriteThere = this.canWrite(above.id) && this.row(at) !== null;
    if (isEmpty) {
      this.#dropRow(on);
      if (canWriteThere && this.#takesWords(at)) this.goTo(at, this.#lengthAt(at));
      else this.stop();
      return true;
    }
    if (above.parentId !== on.parentId) return true;
    if (!canWriteThere) {
      this.sayWhyNot(above.id);
      return true;
    }
    const length = this.#lengthAt(at);
    this.#save();
    const joined = joinToAbove(paper.rowsIn(this.#view, on.parentId), on.id);
    if (!joined) return true;
    this.#household.act(() => this.#writing?.leave());
    this.#writing = null;
    if (!this.#make(...joined.changes)) return true;
    this.on.set(null);
    this.goTo(at, length);
    return true;
  }

  #dropRow(on: On) {
    if (this.#isDraft(on.id)) this.#dropNewRow();
    else {
      this.#household.act(() => this.#writing?.leave());
      const deletes = change({ case: "delete", value: { id: on.id } });
      if (this.#forgetWordless(on.id)) this.#follow(deletes);
      else if (this.row(on)) this.#make(deletes);
    }
    this.#writing = null;
    this.on.set(null);
  }

  #takesWords(at: At): boolean {
    const row = this.row(at);
    return row !== null && (row.is === "item" || holdsWords(row.line) || this.#isPicture(at));
  }

  #lengthAt(at: At): number {
    const text = this.#storedAt(at);
    return this.item(at) ? text.length : shownIn(piecesOf(text, this.nameOf)).length;
  }

  #paste(value: string, caret: number): void {
    const isReturn = /^[^\r\n]*\r?\n[^\r\n]*$/.test(value);
    const [first = "", ...rest] = value.split(/\r?\n|\r/);
    const on = this.on.get();
    if (!on) return;
    if (isReturn && caret === first.length + 1) {
      this.#keepCaret();
      this.#return(on);
      return;
    }
    if (this.#madeAtHours.has(on.id)) {
      const spaced = (words: string) => words.replace(/\s*[\r\n]+\s*/g, " ");
      this.#type(on, spaced(value), spaced(value.slice(0, caret)).length);
      return;
    }
    const before = shownIn(this.piecesOn(on));
    const tail = value.slice(caret);
    const last = rest.at(-1) ?? "";
    const pasted = [...rest.slice(0, -1), last.slice(0, last.length - tail.length)];
    this.#type(on, first, first.length);
    const isKept = (words: string, at: number) =>
      words.trim() !== "" || (at === pasted.length - 1 && tail !== "");
    for (const words of pasted.filter(isKept)) {
      if (this.on.get()?.text !== "") this.press("Enter", false);
      const next = this.on.get();
      if (next && words !== "") this.#type(next, words, words.length);
    }
    const end = this.on.get();
    if (end && tail !== "" && before.endsWith(tail)) {
      const words = shownIn(this.piecesOn(end));
      this.#type(end, words + tail, words.length);
      this.goTo(end, words.length);
    }
  }

  #leave(next: string | null) {
    const on = this.on.get();
    if (!on || on.id === next) return;
    if (this.#justAdded === on.id) this.#justAdded = null;
    this.keepTyped();
    const draft = this.#isDraft(on.id) ? this.#row : null;
    if (draft && on.text !== "") this.#commit(on.text);
    else if (draft) this.#dropNewRow();
    const wrote = this.#writing !== null;
    const isOffline = !this.#household.connection.online.get();
    if (isOffline && (on.isTitle || on.paper.rules)) this.#typeNameBack(on);
    this.#household.act(() => this.#writing?.leave());
    this.#writing = null;
    if (on.isTitle || on.paper.rules) {
      if (this.#newSpace?.name.trim()) this.#makeSpace();
      if (wrote || draft) this.#leaveBudgetRow(on);
      if (!on.isTitle && this.#nameBefore === "") this.#dropNameless(on.id);
      this.#keepTitle(on);
      return;
    }
    if (on.paper.day !== null) return this.#leaveDay(on.id, on.paper);
    const rows = on.paper.rowsIn(this.#view, on.parentId);
    const last = rows.at(-1);
    const id = draft && on.text === "" ? (last && this.#made.has(last.id) ? last.id : null) : on.id;
    if (id === null || (!wrote && !draft) || !rows.some((row) => row.id === id)) return;
    if (this.#opened?.id === id) return;
    const isOpen = this.#isOpen(id);
    const stays = this.#stays(id);
    if (stays) this.#changedPages.add(id);
    const was = this.#openedLines.lineOf(id, this.#view.rows);
    if (was) {
      const isNext = next !== null && was.changes.some((each) => buildsOn(each, new Set([next])));
      if (!stays && !isNext) this.#follow(...was.changes);
      return;
    }
    const changes = leaveRow(rows, id, this.#made, this.#holds(id)).filter(
      (change) =>
        (next === null || !buildsOn(change, new Set([next]))) &&
        !(isOpen && change.case === "itemTurnIntoText"),
    );
    for (const each of changes) if (each.case === "delete") this.#forgetWordless(each.value.id);
    this.#follow(...changes);
  }

  #redate(on: On, changes: readonly ChangeValue[]): boolean {
    if (!this.#make(...changes)) return false;
    const moves = changes.some((each) => each.case === "itemSetWhen");
    if (moves && on.paper.day !== null && this.#redated?.id !== on.id) {
      this.#redated = { id: on.id, all: [] };
    }
    if (changes.length > 0) this.#noteRedated(on.id);
    this.#goOnAs(on.id);
    return true;
  }

  #timesAll(item: Item, when: WhenValue, current: OccurrenceValue): boolean {
    if (timesAllDates(item, when)) return true;
    const isTiming = this.#timing === item.id && changesOneDate(item);
    return isTiming && dayOf(when.starts) === dayOf(current.when.starts);
  }

  #noteRedated(id: string) {
    const redated = this.#redated;
    const done = redated?.id === id ? this.lastDoneTo(id) : null;
    if (redated && done) this.#redated = { id, all: [...redated.all, done] };
  }

  #stopsOffItsHour(on: On, when: WhenValue | null): boolean {
    if (!this.#madeAtHours.has(on.id)) return false;
    if (when && isNamedOn(on.paper, when, clock.get().timeZone)) return false;
    this.stop();
    return true;
  }

  #leaveDay(id: string, { day, around }: Paper) {
    const redated = this.#redated;
    this.#redated = null;
    const item = this.#view.item(id);
    if (!item) return this.#leaveLine(id);
    if (item.title === "" && this.#made.has(id) && !this.#holds(id).rows) {
      this.#follow(change({ case: "delete", value: { id } }));
      return;
    }
    const all = redated?.id === id ? redated.all.filter((done) => this.#undo.has(done)) : [];
    const last = all.at(-1);
    if (!last) return;
    const { today, timeZone } = clock.get();
    if (item.when && around !== null) return;
    const onDay = day === null ? null : { from: day, to: day, timeZone };
    if (onDay && occurrencesBetween(item, this.#view.historyOf(id), onDay).length > 0) return;
    const when = this.#view.currentOf(item, { today, timeZone })?.when;
    const name = named(item.title || "No name");
    const words = when
      ? movedWords(when, { today, timeZone })
      : `is in ${spaceName(this.#view, item.spaceId)}, without a date`;
    messages.sayAbout(last, `${name} ${words}`, () => {
      const joined = this.#undo.join(all);
      if (joined) this.takeBack(joined);
    });
  }

  #leaveLine(id: string) {
    const line = this.#view.rows.line.get(id);
    if (line?.text === "") this.#follow(change({ case: "delete", value: { id } }));
    else if (line) {
      const name = named(shownIn(piecesOf(line.text, this.nameOf)));
      messages.sayAbout(this.lastDoneTo(id), `${name} is in your Inbox`);
    }
  }

  #leaveBudgetRow(on: On) {
    const { rows } = this.#view;
    const item = rows.item.get(on.id);
    const isNew = !on.isTitle && this.#nameBefore === "" && this.#made.has(on.id);
    if (item?.budget) this.#follow(...this.#splitting(item, isNew));
    else if (isNew && rows.line.get(on.id)?.text === "") {
      this.#follow(change({ case: "delete", value: { id: on.id } }));
    }
  }

  #dropNameless(habitId: string) {
    const item = this.#view.item(habitId);
    if (!item?.habit || item.title !== "" || this.#holdsMore(habitId)) return;
    this.#follow(change({ case: "delete", value: { id: habitId } }));
  }

  #typeNameBack({ id, text }: On) {
    const name = this.#nameBefore;
    if (!this.#writing || text.trim() !== "" || name === "") return;
    const erased = this.lastDoneTo(id);
    this.#say(name, name.length);
    const back = this.lastDoneTo(id);
    if (erased && back) this.#undo.join([erased, back]);
  }

  #keepTitle(on: On) {
    const title = this.#nameBefore;
    const problem = on.isTitle ? nameProblem(this.#view.rows, on.id, on.text) : null;
    if (problem !== null && !this.isNewSpace(on.id)) {
      if (on.text.trim() !== "") this.#household.sayRefused(problem);
      if (title !== "" && this.#storedAt(on) !== title && this.canWrite(on.id)) {
        this.#follow(change({ case: "itemSetTitle", value: { itemId: on.id, title } }));
      }
      return;
    }
    if (this.#storedAt(on) !== "" || title === "" || !this.canWrite(on.id)) return;
    const { item, line } = this.#view.rows;
    if (item.has(on.id)) {
      const value = { itemId: on.id, title, keptAsId: newId() };
      this.#follow(change({ case: "itemSetTitle", value }));
    } else if (line.has(on.id)) {
      this.#follow(change({ case: "lineSetText", value: { lineId: on.id, text: title } }));
    }
  }

  #viewChanged() {
    const on = this.on.get();
    if (!on || this.#becomes !== null || this.#isMakingSpace) return;
    const { item, line } = this.#view.rows;
    const writing = this.#writing;
    if (writing && writing.id !== on.id && line.has(writing.id)) {
      this.on.set({ ...on, id: writing.id, parentId: line.get(writing.id)?.parentId ?? "" });
      if (on.typing) this.#keepCaret();
      return;
    }
    const hasGone = !item.has(on.id) && !line.has(on.id);
    if (hasGone || (!on.isTitle && on.paper.leavesOut(this.#view, on.id))) {
      this.#writing = null;
      this.#household.act(() => writing?.leave());
      this.on.set(null);
      this.#closeLists();
      return;
    }
    if (this.#household.isTakenOut(on.id)) return this.stop();
    if (writing && this.#household.writerOf(on.id)) {
      this.sayWhyNot(on.id);
      this.stop();
      return;
    }
    const parentId = (item.get(on.id) ?? line.get(on.id))?.parentId ?? "";
    if (!on.isTitle && parentId !== on.parentId) this.on.set({ ...on, parentId });
    if (writing && writing.text !== on.text && writing.id === on.id) this.#takeWords(writing.text);
    else if (!writing && !this.#isDraft(on.id)) this.#takeWords(this.#storedAt(on));
  }

  #connectionChanged() {
    const { id } = this.on.get() ?? {};
    const isOnline = this.#household.connection.online.get();
    if (!isOnline && id !== undefined && id === this.#opened?.id) this.#sync.keepOpen(id);
    this.#leaveIfClosed();
  }

  #leaveIfClosed() {
    const on = this.on.get();
    const writes = on?.typing || this.#writing !== null;
    if (on && writes && !this.canWrite(on.id)) this.stop();
  }

  #takeWords(text: string) {
    const on = this.on.get();
    if (!on || on.text === text) return;
    const show = (stored: string) =>
      this.item(on) ? stored : shownIn(piecesOf(stored, this.nameOf));
    const [before, after] = [show(on.text), show(text)];
    const [from, to] = [on.from, on.to].map((at) => movedCaret(before, after, at)) as [
      number,
      number,
    ];
    this.on.set({ ...on, text, from, to });
    if (on.typing) this.#keepCaret();
  }

  #pageUsed() {
    const { pageId } = this.on.get()?.paper ?? {};
    if (pageId !== undefined && pageId !== this.#places.inUse.get()) this.stop();
  }

  #pageChanged() {
    const { trail } = this.#places.place.get();
    const on = this.on.get();
    if (on && !this.#places.isShown(on.paper.pageId)) this.stop();
    const space = this.#newSpace;
    if (space && !this.#isOpen(space.id)) {
      whenStill(() => {
        if (this.#newSpace?.id === space.id && !this.#stays(space.id)) this.#dropNewSpace();
      });
    }
    const opened = this.#opened;
    if (!opened || trail.some(({ id }) => id === opened.id)) return;
    whenStill(() => {
      if (this.#opened === opened && !this.#stays(opened.id)) this.#dropOpened();
    });
  }
}

const mostToLink = 3;

const plain = { bold: false, italic: false, marks: [] };

function withoutAt(words: string): string {
  return words.replace(/^@/, "");
}

function isNamedOn({ day, around }: Paper, when: WhenValue, timeZone: string): boolean {
  const shown = whenShownIn(when, timeZone);
  const isAtHour = timeOf(shown.starts) !== "";
  const isOnDays = lastDayOf(shown) !== dayOf(shown.starts);
  if (around !== null) return isOnDays || (isAtHour && around === "week");
  return isAtHour && !isOnDays && dayOf(shown.starts) === day;
}

type Start = { id: string; parentId: string; position: string; kind: RowKind };

function startOf({ id, changes }: Draft): Start | null {
  const create = changes.at(-1);
  if (create?.case !== "lineCreate" && create?.case !== "itemCreate") return null;
  const { parentId, position } = create.value;
  const kind = create.case === "itemCreate" ? "task" : (create.value.kind as RowKind);
  return { id, parentId, position, kind };
}

function draftOf({ id, parentId, position, kind }: Start): ChangeValue {
  return kind === "task"
    ? change({ case: "itemCreate", value: { itemId: id, parentId, position, task: true } })
    : change({ case: "lineCreate", value: { lineId: id, parentId, position, kind } });
}

function turnsInto(id: string, kind: RowKind): ChangeValue {
  return kind === "task"
    ? change({ case: "lineTurnIntoItem", value: { lineId: id, task: true } })
    : change({ case: "lineSetKind", value: { lineId: id, kind } });
}

function kindTurnedInto(id: string, changes: readonly ChangeValue[]): RowKind | null {
  const kinds = changes.flatMap((each): RowKind[] => {
    if (!idsChangedBy(each).includes(id)) return [];
    if (each.case === "lineSetKind") return [each.value.kind as RowKind];
    if (each.case === "lineTurnIntoItem") return ["task"];
    return each.case === "itemTurnIntoText" ? [LineKind.TEXT] : [];
  });
  return kinds.at(-1) ?? null;
}

function isBroughtBackBy(changes: readonly ChangeValue[], id: string): boolean {
  return changes.some((each) => each.case === "restore" && each.value.id === id);
}

function placeMovedTo(
  id: string,
  changes: readonly ChangeValue[],
): Pick<Start, "parentId" | "position"> | null {
  const moves = changes.flatMap((each) =>
    each.case === "move" && each.value.id === id ? [each.value] : [],
  );
  const { parentId, position } = moves.at(-1) ?? {};
  return parentId === undefined || position === undefined ? null : { parentId, position };
}

function withWords({ id, changes }: Draft, text: string): ChangeValue[] {
  return changes.map((each) => {
    if (each.case === "lineCreate" && each.value.lineId === id) {
      return { case: each.case, value: { ...each.value, text } };
    }
    if (each.case === "itemCreate" && each.value.itemId === id) {
      return { case: each.case, value: { ...each.value, title: text } };
    }
    return each;
  });
}
