import { messages } from "../frame/messages";
import { Store } from "../frame/store";
import type { Household } from "../household/household";
import type { HouseholdView } from "../household/view";
import type { Editor } from "../writing/editor";
import type { Paper } from "../writing/paper";
import type { Place } from "./landing";

/** Rows of a page someone holds, with the one they took hold of. */
export type Held = {
  paper: Paper;
  id: string;
  ids: readonly string[];
  wereInside: boolean;
  hasHeading: boolean;
};

/** What held rows are over: a place on the page, or a space along the bottom. */
export type Over = { place: Place } | { spaceId: string };

/** Rows of a page someone chose, in the order they lie. */
export type Chosen = { paper: Paper; ids: readonly string[] };

/** What shows over the page while rows are held: the card under the finger, and the spaces along the
 *  bottom, each by its id. */
export type HeldViews = {
  card: HTMLElement | null;
  spaces: HTMLElement | null;
  readonly tiles: Map<string, HTMLElement>;
};

/** The rows someone holds or chose on a page, and what they do with them: drop them somewhere else,
 *  or move, send or delete those they chose. */
export class Holding {
  readonly held = new Store<Held | null>(null);
  readonly over = new Store<Over | null>(null);
  readonly chosen = new Store<Chosen | null>(null);
  /** The page that files are dragged over, from outside Foyer. */
  readonly dropping = new Store<Paper | null>(null);
  /** Whether the spaces show for the chosen rows to go to. */
  readonly sending = new Store(false);
  readonly views: HeldViews = { card: null, spaces: null, tiles: new Map() };
  readonly #editor: Editor;
  readonly #household: Household;

  constructor(editor: Editor, household: Household) {
    this.#editor = editor;
    this.#household = household;
  }

  /** Follows the household until the function it gives is called: what goes away isn't held or
   *  chosen any more. */
  follow(): () => void {
    const stops = [
      this.#household.view.follow(() => this.#viewChanged()),
      this.#editor.on.follow(() => this.#editor.on.get() && this.stop()),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }

  /** Whether someone can take hold of a row. */
  canHold(paper: Paper, id: string): boolean {
    return this.#editor.moves.heldWith(paper, id).length > 0;
  }

  /** Takes hold of a row, with what moves along with it, or with the others that are chosen. */
  lift(paper: Paper, id: string) {
    const { moves } = this.#editor;
    const chosen = this.chosen.get();
    const ids = chosen?.ids.includes(id) ? chosen.ids : moves.heldWith(paper, id);
    if (ids.length === 0) return;
    messages.shown.set(null);
    this.over.set(null);
    this.held.set({
      paper,
      id,
      ids,
      wereInside: this.#parentOf(id) !== paper.id,
      hasHeading: ids.some((each) => moves.isHeading(each)),
    });
    this.#choose(null);
  }

  /** Notes what the held rows are over. */
  hover(over: Over | null) {
    if (JSON.stringify(over) !== JSON.stringify(this.over.get())) this.over.set(over);
  }

  /** Lets go of the held rows: where they are when they were moved, and otherwise they're chosen. */
  letGo(wereMoved: boolean) {
    const [held, over] = [this.held.get(), this.over.get()];
    if (held && !wereMoved) this.#choose(held);
    this.held.set(null);
    this.over.set(null);
    if (!held || !wereMoved) return;
    const { paper, ids } = held;
    const { moves } = this.#editor;
    if (!over) moves.sayWhyTheyStay(ids);
    else if ("spaceId" in over) moves.send(ids, over.spaceId);
    else moves.land(paper, ids, over.place);
  }

  /** Puts back what's held, and chooses nothing. */
  stop() {
    this.held.set(null);
    this.over.set(null);
    this.#choose(null);
  }

  /** Chooses one more row, or lets go of one that was chosen. */
  toggle(id: string) {
    const chosen = this.chosen.get();
    if (!chosen) return;
    const { paper, ids } = chosen;
    const all = ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id];
    this.#choose({ paper, ids: paper.inOrder(this.#view, all) });
  }

  /** What can be done with the chosen rows. */
  get can(): { up: boolean; down: boolean; inside: boolean; out: boolean; send: boolean } {
    const chosen = this.chosen.get();
    if (!chosen) return { up: false, down: false, inside: false, out: false, send: false };
    const { paper, ids } = chosen;
    const { moves } = this.#editor;
    return {
      up: moves.canStep(paper, ids, "up"),
      down: moves.canStep(paper, ids, "down"),
      inside: moves.canPutInside(paper, ids),
      out: this.#parentOf(ids[0]) !== paper.id,
      send: paper.rules !== null || moves.canSend(ids),
    };
  }

  /** Moves the chosen rows past the row above them, or below. */
  step(way: "up" | "down") {
    const chosen = this.chosen.get();
    if (chosen) this.#editor.moves.step(chosen.paper, chosen.ids, way);
  }

  /** Puts the chosen rows inside the item above them. */
  putInside() {
    const chosen = this.chosen.get();
    if (chosen) this.#editor.moves.putInside(chosen.paper, chosen.ids);
  }

  /** Takes the chosen rows out of the item they're in. */
  takeOut() {
    const chosen = this.chosen.get();
    if (chosen) this.#editor.moves.takeOut(chosen.ids);
  }

  /** Sends the chosen rows to a space, or to a place that the rules of their page have for them. */
  send(placeId: string) {
    const chosen = this.chosen.get();
    this.#choose(null);
    if (!chosen) return;
    const { paper, ids } = chosen;
    const { moves } = this.#editor;
    if (paper.rules) moves.sendWithin(paper.rules, ids, placeId);
    else moves.send(ids, placeId);
  }

  /** Deletes the chosen rows. */
  delete() {
    const chosen = this.chosen.get();
    if (chosen) this.#editor.moves.delete(chosen.ids, { deleted: () => this.#choose(null) });
  }

  get #view(): HouseholdView {
    return this.#household.view.get();
  }

  #parentOf(id = ""): string | undefined {
    const { item, line } = this.#view.rows;
    return (item.get(id) ?? line.get(id))?.parentId;
  }

  #choose(chosen: Chosen | null) {
    this.sending.set(false);
    this.chosen.set(chosen && chosen.ids.length > 0 ? chosen : null);
  }

  #viewChanged() {
    const isThere = (id: string) => this.#parentOf(id) !== undefined;
    const held = this.held.get();
    if (held && !held.ids.every(isThere)) this.stop();
    const chosen = this.chosen.get();
    if (!chosen) return;
    const ids = chosen.paper.inOrder(this.#view, chosen.ids);
    if (ids.join() !== chosen.ids.join()) this.#choose({ ...chosen, ids });
  }
}
