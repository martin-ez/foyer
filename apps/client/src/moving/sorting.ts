import { changeWhen, putOn, startingOn } from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { messages, named } from "../frame/messages";
import type { Places } from "../frame/places";
import { Store } from "../frame/store";
import { clock } from "../household/clock";
import { movedWords } from "../household/date-words";
import type { Household } from "../household/household";
import { moveOnCalendar } from "../household/moving";
import { toSort } from "../household/to-sort";
import type { Editor } from "../writing/editor";
import type { Paper } from "../writing/paper";

/** The line someone is sorting, on the page of their Inbox. */
export type Lit = { paper: Paper; id: string };

/** Empties the Inbox one line at a time: one is lit, and what's done with it lights the next one,
 *  until there's none after it. Undoing it lights the line again. */
export class Sorting {
  /** The line that's lit, or null while nobody sorts. */
  readonly lit = new Store<Lit | null>(null);
  /** Whether a month shows, to give the line a day. */
  readonly dating = new Store(false);
  readonly #editor: Editor;
  readonly #household: Household;
  readonly #places: Places;
  #order: readonly string[] = [];

  constructor(editor: Editor, household: Household, places: Places) {
    this.#editor = editor;
    this.#household = household;
    this.#places = places;
  }

  /** Follows the household and where someone is until the function it gives is called: a line that
   *  went away lights the next one, and going elsewhere stops sorting. */
  follow(): () => void {
    const stops = [
      this.#household.view.follow(() => this.#viewChanged()),
      this.#places.place.follow(() => this.stop()),
      this.#editor.on.follow(() => this.#editor.on.get() && this.stop()),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }

  /** Starts sorting, from the first line that waits. */
  start(paper: Paper) {
    this.#editor.stop();
    messages.drop();
    const [first] = this.#left;
    if (first !== undefined) this.#light({ paper, id: first });
  }

  /** Lights another line, or the one that `id` is inside. */
  light(id: string) {
    const lit = this.lit.get();
    const { item, line } = this.#view.rows;
    const outer = (item.get(id) ?? line.get(id))?.parentId ?? "";
    const found = [id, outer].find((each) => this.#left.includes(each));
    if (lit && found !== undefined) this.#light({ ...lit, id: found });
  }

  /** Sends the line to the end of a space. */
  send(spaceId: string) {
    const lit = this.lit.get();
    if (lit) this.#editor.moves.send([lit.id], spaceId, { undone: () => this.#lightAgain(lit) });
  }

  /** Deletes the line. */
  delete() {
    const lit = this.lit.get();
    if (lit) this.#editor.moves.delete([lit.id], { undone: () => this.#lightAgain(lit) });
  }

  /** Leaves the line where it is, and lights the next one. */
  skip() {
    const lit = this.lit.get();
    if (!lit) return;
    const name = named(this.#editor.moves.nameOf(lit.id));
    messages.say(`${name} stays in your Inbox`, () => this.#lightAgain(lit));
    this.#lightNext();
  }

  /** Puts the line on a day, or takes its date away for null, and stays on it. */
  putOn(day: string | null) {
    const item = this.#view.item(this.lit.get()?.id ?? "");
    this.dating.set(false);
    if (!item) return;
    const current = this.#view.currentOf(item, clock.get());
    const { timeZone } = clock.get();
    const moved = (to: string) =>
      current ? putOn(current.when, { day: to, timeZone }) : startingOn(null, to);
    const when = day === null ? null : moved(day);
    if (current && when) {
      const date = { id: item.id, occurrence: current.occurrence, when: current.when };
      return moveOnCalendar(this.#household, this.#editor, date, when);
    }
    const done = this.#editor.make(...changeWhen(rowOf(item), when, current));
    const words = when ? movedWords(when, clock.get()) : "has no date now";
    if (done) {
      messages.sayAbout(done, `${named(item.title || "No name")} ${words}`, () =>
        this.#editor.takeBack(done),
      );
    }
  }

  /** Goes back to the Inbox as it was before sorting. */
  stop() {
    this.#light(null);
  }

  get #view() {
    return this.#household.view.get();
  }

  get #left(): string[] {
    return toSort(this.#view, clock.get());
  }

  #light(lit: Lit | null) {
    this.#order = lit ? this.#left : [];
    this.dating.set(false);
    this.lit.set(lit);
  }

  #lightNext() {
    const lit = this.lit.get();
    if (!lit) return;
    const left = this.#left;
    const after = this.#order.slice(this.#order.indexOf(lit.id) + 1);
    const next = after.find((id) => left.includes(id));
    this.#light(next === undefined ? null : { ...lit, id: next });
  }

  #lightAgain(lit: Lit) {
    const isHere = this.#places.isShown(lit.paper.pageId);
    const isFree = this.#editor.on.get() === null;
    if (isHere && isFree && this.#left.includes(lit.id)) this.#light(lit);
  }

  #viewChanged() {
    const lit = this.lit.get();
    if (!lit) return;
    const left = this.#left;
    if (left.includes(lit.id)) this.#order = left;
    else this.#lightNext();
  }
}

function rowOf(item: Item) {
  return { is: "item", id: item.id, position: item.position, item } as const;
}
