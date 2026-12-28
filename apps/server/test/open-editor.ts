import { itemMark, newId } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { expect, vi } from "vitest";
import { BudgetPaper } from "../../client/src/budget/budget-paper";
import { budgetPageId, kindAt } from "../../client/src/budget/kinds";
import type { Browser } from "../../client/src/frame/browser";
import { messages } from "../../client/src/frame/messages";
import { OpenThings } from "../../client/src/frame/open-things";
import { Places } from "../../client/src/frame/places";
import type { Trail } from "../../client/src/frame/trail";
import { clock } from "../../client/src/household/clock";
import { Household } from "../../client/src/household/household";
import type { Photos } from "../../client/src/pictures/photos";
import { budgetSpaceOf } from "../../client/src/sync/rows";
import { Editor } from "../../client/src/writing/editor";
import { Paper } from "../../client/src/writing/paper";
import { shownIn } from "../../client/src/writing/words";
import { itemCreate, jpeg, lineCreate } from "./device";
import type { OpenApp } from "./open-app";

const today = "2026-12-22";

const jpgsArePictures: Photos = {
  comingWords: "",
  pick: async () => [new File([], "picked.jpg")],
  prepare: async (file) => {
    if (file.name.endsWith(".icloud")) return "inCloud";
    if (!file.name.endsWith(".jpg")) return null;
    return { picture: jpeg(1600, 1200), thumbnail: jpeg(512, 384), width: 1600, height: 1200 };
  },
  show: () => "blob:here",
  hide: () => {},
};

/** A page of the app someone writes on, on a device with a keyboard: the household, the page's
 *  paper and the editor, without the views. */
export class OpenEditor {
  readonly #app: OpenApp;
  readonly household: Household;
  readonly editor: Editor;
  readonly paper: Paper;
  readonly places: Places;

  constructor(app: OpenApp, pageId: string, from?: OpenEditor, day: string | null = null) {
    this.#app = app;
    this.paper = day === null ? paperOf(app, pageId) : new Paper(pageId, pageId, { day });
    if (from) {
      ({ household: this.household, editor: this.editor, places: this.places } = from);
      this.editor.shown(this.paper);
      return;
    }
    clock.set({ today, timeZone: "Europe/Madrid" });
    this.household = new Household(app.sync, () => {});
    this.household.follow();
    this.places = new Places(browserAt(`/${pageId}`), new OpenThings(), (id) => wayTo(id), {
      besideOf: () => null,
      isWhole: () => false,
    });
    this.editor = new Editor(this.household, app.sync, this.places, jpgsArePictures);
    this.editor.follow();
    this.editor.pictures.follow();
    this.editor.shown(this.paper);
  }

  /** Opens a page after adding these rows to it, where `[ ] ` starts a task and `# ` a heading. */
  static async on(app: OpenApp, pageId: string, rows: string[]): Promise<OpenEditor> {
    for (const [index, row] of rows.entries()) {
      const position = String.fromCharCode(97 + index);
      const task = row.match(/^\[ \] (.*)$/)?.[1];
      const heading = row.match(/^# (.*)$/)?.[1];
      const kind = heading === undefined ? LineKind.TEXT : LineKind.HEADING;
      app.make(
        task === undefined
          ? lineCreate(newId(), pageId, heading ?? row, { position, kind })
          : itemCreate(newId(), pageId, { position, title: task, task: true }),
      );
    }
    await app.sent();
    return new OpenEditor(app, pageId);
  }

  /** Opens the page that lists what's on a day, over another when it's given. */
  static onDay(app: OpenApp, day: string, from?: OpenEditor): OpenEditor {
    const opened = new OpenEditor(app, day, from, day);
    opened.#focus();
    return opened;
  }

  /** Opens the page of the row someone is on, over this one. */
  open(): OpenEditor {
    const { id = "" } = this.editor.on.get() ?? {};
    this.editor.open();
    const opened = new OpenEditor(this.#app, id, this);
    opened.#focus();
    return opened;
  }

  /** Opens the page of the row someone is on, over this one, and goes on typing there. */
  goInto(): OpenEditor {
    const { id = "" } = this.editor.on.get() ?? {};
    this.editor.goInto();
    const opened = new OpenEditor(this.#app, id, this);
    opened.#focus();
    return opened;
  }

  /** The words of each row on the page as someone sees them, with a mark before what isn't text. */
  get page(): string[] {
    const view = this.household.view.get();
    const on = this.editor.on.get();
    return this.paper.rows(view).flatMap((each) =>
      [each, ...each.inside].map(({ row, parentId }) => {
        const stored = row.is === "item" ? row.item.title : row.line.text;
        const words = on?.id === row.id ? on.text : stored;
        const mark =
          row.is === "line"
            ? ["", "", "# ", "## ", "- ", "1. ", "(picture) "][row.line.kind]
            : null;
        const box = row.is === "item" && (row.item.task ? "[ ] " : "[] ");
        return `${parentId === this.paper.id ? "" : "  "}${mark ?? box}${words}`;
      }),
    );
  }

  /** The words someone is on, with a bar where the caret is. */
  get writing(): string | null {
    const on = this.editor.on.get();
    if (!on) return null;
    const words = shownIn(this.editor.piecesOn(on));
    return `${words.slice(0, on.to)}|${words.slice(on.to)}`;
  }

  /** The ids of the page's own rows, in order. */
  ids(): string[] {
    return this.household.view
      .get()
      .rowsIn(this.paper.id)
      .map(({ id }) => id);
  }

  /** Lets time pass without anything typed. */
  wait(time: number): void {
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + time);
  }

  /** Takes away what the app said last. */
  quiet(): void {
    messages.shown.set(null);
  }

  /** What the app said last. */
  get said(): string | null {
    return messages.shown.get()?.words ?? null;
  }

  /** What only screen readers were told last. */
  get spoken(): string | null {
    return messages.spoken.get()?.words ?? null;
  }

  /** Presses the button on what the app said last. */
  takeOffer(): void {
    messages.take();
  }

  /** Puts the caret in the row whose words start with these: at the end, or before `before`. */
  tap(start: string, before?: string): void {
    const view = this.household.view.get();
    for (const each of this.paper.rows(view).flatMap((row) => [row, ...row.inside])) {
      const { row, parentId } = each;
      const words = row.is === "item" ? row.item.title : row.line.text;
      if (!words.startsWith(start)) continue;
      const at = before === undefined ? words.length : words.indexOf(before);
      this.editor.goTo({ paper: this.paper, id: row.id, parentId, isTitle: false }, at);
      this.#focus();
      return;
    }
    throw new Error(`Nothing on the page starts with "${start}".`);
  }

  /** Taps the button that adds a row. */
  add(): void {
    this.editor.add(this.paper);
    this.#focus();
  }

  /** Taps the hours of the day the page shows, `at` some minutes into it. */
  startAt(at: number, minutes: number): void {
    this.editor.startAt(this.paper, at, minutes);
    this.#focus();
  }

  /** Types these words, one letter at a time. */
  type(words: string): void {
    this.#focus();
    for (const letter of words) this.#edit((before, after) => [before + letter, after]);
  }

  /** Pastes files with these names where someone is. */
  async addPictures(...names: string[]): Promise<void> {
    const spot = this.editor.spot();
    if (!spot) throw new Error("Nobody is writing.");
    await this.editor.pictures.add(
      spot,
      names.map((name) => new File([], name)),
    );
    this.#focus();
  }

  /** Pastes this text at the caret. */
  paste(text: string): void {
    this.#focus();
    this.#edit((before, after) => [before + text, after]);
  }

  /** Presses a key, which does in the words what it does in any field when the editor leaves it. */
  press(...keys: string[]): void {
    for (const key of keys) {
      const isDone = this.editor.press(key, false);
      this.#focus();
      if (!isDone && key === "Backspace") {
        this.#edit((before, after) => [before.slice(0, -1), after]);
      }
    }
  }

  /** Waits until the page shows these rows. */
  async shows(app: OpenApp, rows: string[]): Promise<void> {
    await app.shows(() => expect(this.page).toEqual(rows));
  }

  #edit(edit: (before: string, after: string) => [string, string]): void {
    const on = this.editor.on.get();
    if (!on) throw new Error("Nobody is writing.");
    const words = shownIn(this.editor.piecesOn(on));
    const [before, after] = edit(words.slice(0, on.from), words.slice(on.to));
    this.editor.type(on.id, before + after, before.length);
    const isMoved = this.editor.wanted.get() !== null;
    if (isMoved) this.#focus();
    else this.editor.choose(on.id, before.length, before.length);
  }

  #focus(): void {
    const wanted = this.editor.wanted.get();
    if (!wanted) return;
    this.editor.took(wanted);
    this.editor.choose(wanted.id, wanted.from, wanted.to);
  }
}

/** A link to an item, as a line's text stores it. */
export function linkTo(itemId: string): string {
  return `[](${itemMark(itemId)})`;
}

function wayTo(id: string): Trail {
  return [{ id, way: "place" }];
}

function browserAt(address: string): Browser {
  const kept = { read: () => null, write: () => {} };
  return {
    pathname: () => address,
    at: () => null,
    push: () => {},
    replace: () => {},
    go: () => {},
    whenPopped: () => {},
    whenSeen: () => {},
    entries: kept,
    lastPlace: kept,
    openedLately: kept,
    madePuzzles: kept,
    halfwayPuzzles: kept,
    now: () => Date.now(),
  };
}

function paperOf({ state }: OpenApp, pageId: string): Paper {
  const isBudgets = pageId === budgetPageId || kindAt(pageId) !== null;
  if (isBudgets) return new BudgetPaper(budgetSpaceOf(state.rows)?.id ?? "", pageId);
  const onlyWords = state.rows.item.get(pageId)?.budget !== undefined;
  return new Paper(pageId, pageId, { onlyWords });
}
