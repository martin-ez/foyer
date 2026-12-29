import {
  type DayPlace,
  heldOnDays,
  isSamePlace,
  placeForRow,
  rowOver,
} from "../calendar/held-on-days";
import { type DropSpot, droppingOn } from "../frame/dropping";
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

/** Something that opens once held rows rest on it for a moment. */
export type Opener = { open: () => void };

/** What held rows are over: a place on a page, a space along the bottom of a phone, a place of the
 *  calendar's days, what opens the hours in place of a list, or on a wide screen, a spot beside the
 *  columns. */
export type Over =
  | { paper: Paper; place: Place }
  | { spaceId: string }
  | { spot: DropSpot }
  | { on: DayPlace }
  | { opens: Opener };

const opensAfter = 340;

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
  /** Whether what's held opened the hours in place of the list it's from, and is over them now. */
  readonly isOnHours = new Store(false);
  readonly chosen = new Store<Chosen | null>(null);
  /** The page that files are dragged over, from outside Foyer. */
  readonly dropping = new Store<Paper | null>(null);
  /** Whether the spaces show for the chosen rows to go to. */
  readonly sending = new Store(false);
  /** Whether a month shows, to give the chosen rows another day. */
  readonly dating = new Store(false);
  /** The pages whose rows can be held now. */
  readonly papers = new Set<Paper>();
  readonly views: HeldViews = { card: null, spaces: null, tiles: new Map() };
  readonly #editor: Editor;
  readonly #household: Household;
  #opening: ReturnType<typeof setTimeout> | undefined;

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
    return this.papers.has(paper) && this.#editor.moves.heldWith(paper, id).length > 0;
  }

  /** Whether what's held can land between the rows of a page. */
  canLandOn(paper: Paper): boolean {
    const held = this.held.get();
    if (!held || paper.day !== null) return false;
    if (paper === held.paper) return true;
    const isLikeOthers = !paper.rules && !paper.onlyWords;
    return isLikeOthers && this.#editor.moves.canPutAtEnd(held.ids, paper.id);
  }

  /** Whether a spot beside the columns takes what's held. */
  takes({ kind, id }: DropSpot): boolean {
    const held = this.held.get();
    if (!held) return false;
    const { moves } = this.#editor;
    if (kind === "level") return moves.canPutAtEnd(held.ids, id);
    if (id === "today") return moves.canPutOnToday(held.ids);
    return moves.canSend(held.ids) && this.#spaceAt(id) !== null;
  }

  /** Where on the calendar's days what's held would go from a place of them, or null when it can't:
   *  only what can be on Today can be on another day. */
  goesOn(place: DayPlace): DayPlace | null {
    const held = this.held.get();
    if (!held || !this.#editor.moves.canPutOnToday(held.ids)) return null;
    return placeForRow(place);
  }

  /** Takes hold of a row, with what moves along with it, or with the others that are chosen. */
  lift(paper: Paper, id: string) {
    const { moves } = this.#editor;
    const chosen = this.chosen.get();
    const ids = chosen?.ids.includes(id) ? chosen.ids : moves.heldWith(paper, id);
    if (ids.length === 0) return;
    messages.shown.set(null);
    this.#leave();
    this.held.set({
      paper,
      id,
      ids,
      wereInside: paper.day === null && this.#parentOf(id) !== paper.id,
      hasHeading: ids.some((each) => moves.isHeading(each)),
    });
    this.#choose(null);
  }

  /** Notes what the held rows are over, which opens once they rest on it, when it's something that
   *  does. */
  hover(over: Over | null) {
    if (isSame(over, this.over.get())) return;
    clearTimeout(this.#opening);
    if (over && "opens" in over) {
      this.#opening = setTimeout(() => {
        this.hover(null);
        this.isOnHours.set(true);
        over.opens.open();
      }, opensAfter);
    }
    this.over.set(over);
    droppingOn.set(over && "spot" in over ? over.spot : null);
    const held = this.held.get();
    const date =
      over && "on" in over && held ? this.#editor.moves.dateOf(held.paper, held.id) : null;
    heldOnDays.set(over && "on" in over && date ? rowOver(date, over.on) : null);
  }

  /** Lets go of the held rows: where they are when they were moved, and otherwise they're chosen. */
  letGo(wereMoved: boolean) {
    const [held, over] = [this.held.get(), this.over.get()];
    const isOnHours = this.isOnHours.get();
    if (held && !wereMoved) this.#choose(held);
    this.held.set(null);
    this.#leave();
    if (!held || !wereMoved || (!over && isOnHours)) return;
    const { paper, ids } = held;
    const { moves } = this.#editor;
    if (!over) moves.sayWhyTheyStay(ids);
    else if ("opens" in over) return;
    else if ("spaceId" in over) moves.send(ids, over.spaceId, { from: paper });
    else if ("spot" in over) this.#dropOn(over.spot, held);
    else if ("on" in over) moves.putOnDay(paper, ids, over.on);
    else moves.land(over.paper, ids, over.place, paper);
  }

  /** Puts back what's held, and chooses nothing. */
  stop() {
    this.held.set(null);
    this.#leave();
    this.#choose(null);
  }

  /** Chooses a row, with what moves along with it. */
  choose(paper: Paper, id: string) {
    this.#choose({ paper, ids: this.#editor.moves.heldWith(paper, id) });
  }

  /** Chooses a row, adds it to those chosen on its page, or lets go of it when it's one of them. */
  pick(paper: Paper, id: string) {
    if (this.chosen.get()?.paper === paper) this.toggle(id);
    else this.choose(paper, id);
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
      out: paper.day === null && this.#parentOf(ids[0]) !== paper.id,
      send: paper.rules ? paper.rules.places.length > 0 : moves.canSend(ids),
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
    if (paper.rules) moves.sendWithin(paper, ids, placeId);
    else moves.send(ids, placeId, { from: paper });
  }

  /** The first and the last day the chosen rows are on, or null when that's not the same for all. */
  get days(): { first: string; last: string } | null {
    const { paper, ids } = this.chosen.get() ?? {};
    return paper && ids ? this.#editor.moves.daysOf(paper, ids) : null;
  }

  /** Puts the chosen rows on a day, at the time they were at, those that repeat just this once. */
  putOn(day: string) {
    const chosen = this.chosen.get();
    this.#choose(null);
    if (chosen) this.#editor.moves.putOnDay(chosen.paper, chosen.ids, { over: "month", day });
  }

  /** Deletes the chosen rows, or on Today or a day, only that date of those that repeat. */
  delete() {
    const { paper, ids } = this.chosen.get() ?? {};
    if (!paper || !ids) return;
    this.#editor.moves.delete(ids, { from: paper, deleted: () => this.#choose(null) });
  }

  #leave() {
    this.hover(null);
    this.isOnHours.set(false);
  }

  get #view(): HouseholdView {
    return this.#household.view.get();
  }

  #spaceAt(id: string): string | null {
    const { inbox, spaces } = this.#view;
    if (id === "inbox") return inbox?.id ?? null;
    return spaces.some((space) => space.id === id) ? id : null;
  }

  #dropOn({ kind, id }: DropSpot, { paper, ids }: Held) {
    const { moves } = this.#editor;
    if (kind === "level") return moves.putAtEnd(paper, ids, id);
    if (id === "today") return moves.putOnToday(paper, ids);
    const spaceId = this.#spaceAt(id);
    return spaceId !== null && moves.send(ids, spaceId, { from: paper });
  }

  #parentOf(id = ""): string | undefined {
    const { item, line } = this.#view.rows;
    return (item.get(id) ?? line.get(id))?.parentId;
  }

  #choose(chosen: Chosen | null) {
    this.sending.set(false);
    this.dating.set(false);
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

function isSame(one: Over | null, other: Over | null): boolean {
  if (one === null || other === null) return one === other;
  if ("spaceId" in one) return "spaceId" in other && one.spaceId === other.spaceId;
  if ("spot" in one) {
    return "spot" in other && one.spot.id === other.spot.id && one.spot.kind === other.spot.kind;
  }
  if ("on" in one) {
    return "on" in other && isSamePlace(one.on, other.on);
  }
  if ("opens" in one) return "opens" in other && one.opens === other.opens;
  if (!("place" in other) || one.paper !== other.paper) return false;
  const [here, there] = [one.place, other.place];
  return here.parentId === there.parentId && here.after === there.after && here.y === there.y;
}
