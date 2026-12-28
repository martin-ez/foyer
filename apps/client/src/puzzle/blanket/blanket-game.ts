import {
  type Blanket,
  canBeSewn,
  cantCover,
  isBlanketFinished,
  type LaidCloths,
  nothingLaid,
  solvedBlanket,
  stillToCome,
  withCloth,
  withCut,
  withoutCut,
} from "@foyer/shared";
import { paces, puzzleWaits } from "../../design/tokens";
import { Store } from "../../frame/store";
import type { Play, ToldOfPlay } from "../game";
import { cutWords, heldWords, laidWords, toGoWords } from "./board-words";

/** A cloth someone holds, or that's on its way to where it goes once they let go of it. */
export type Held = {
  index: number;
  /** The corner it lay on, or null when it was beside the board. */
  from: number | null;
  /** The corner it would lie on, or null while it's off the board or hangs over its edge. */
  over: number | null;
  /** The squares it can't cover from there. */
  cant: readonly number[];
  isLetGo: boolean;
};

/** What changed last on the board: how many cloths each square still waited for before and since, and
 *  the cloth that came down, or null. `count` goes up with each change. */
export type Change = {
  count: number;
  was: readonly (number | null)[];
  now: readonly (number | null)[];
  laid: number | null;
};

/** What a board shows. */
export type OnBoard = {
  laid: LaidCloths;
  /** The cloths on the board, from the first one laid to the last, which a finger takes first. */
  order: readonly number[];
  held: Held | null;
  /** How far along the long cloth is being cut, or 0. */
  cutting: number;
  change: Change;
  /** The squares that couldn't be covered the last time a cloth was let go of where it doesn't fit.
   *  `count` goes up each time. */
  refused: { count: number; squares: readonly number[] };
  /** Whether it's finished and its last cloth lies. */
  isFinished: boolean;
};

/** Where someone lets go of a cloth: over the corner it would lie on, where it was, beside the board,
 *  or right where they took it, as a tap does. */
export type LetGo = "here" | "back" | "beside" | "tapped";

/** A blanket someone makes: the cloths they hold, lay, take back, cut and sew, until it's finished.
 *  What they let go of counts at once, and shows on the board once it has `land`ed. */
export class BlanketGame implements Play {
  readonly blanket: Blanket;
  readonly shown: Store<OnBoard>;
  readonly hasBegun: Store<boolean>;
  readonly settlesIn: number =
    paces.layCloth.duration + paces.blanketEnds.duration - puzzleWaits.solved;
  readonly #told: ToldOfPlay<LaidCloths>;
  readonly #past: LaidCloths[];
  #isOver = false;
  #sews = false;

  constructor(blanket: Blanket, left: LaidCloths | null, told: ToldOfPlay<LaidCloths>) {
    this.blanket = blanket;
    this.#told = told;
    this.#past = stepsTo(blanket, left);
    this.hasBegun = new Store(this.#past.length > 0);
    this.shown = new Store(boardOf(blanket, left ?? nothingLaid(blanket)));
  }

  /** Whether it's finished, so that nothing moves any more. */
  get isOver(): boolean {
    return this.#isOver;
  }

  /** Takes hold of a cloth, and says whether it could. */
  takeHold(index: number): boolean {
    if (this.#isOver) return false;
    this.putDown();
    const now = this.shown.get();
    const from = now.laid.corners[index];
    if (from === undefined) return false;
    this.shown.set({ ...now, held: { index, from, over: from, cant: [], isLetGo: false } });
    return true;
  }

  /** Holds the cloth over the corner it would lie on, or null for none. */
  holdOver(corner: number | null) {
    const now = this.shown.get();
    const { held, laid } = now;
    if (!held || held.isLetGo || held.over === corner) return;
    const cant = corner === null ? [] : cantCover(this.blanket, laid, held.index, corner);
    this.shown.set({ ...now, held: { ...held, over: corner, cant } });
  }

  /** Lets go of the held cloth, and gives the corner it goes to, or null for beside the board, and
   *  whether it was refused where it was let go of. */
  letGo(where: LetGo): { to: number | null; isRefused: boolean } {
    const now = this.shown.get();
    const { held, laid } = now;
    if (!held || held.isLetGo) return { to: null, isRefused: false };
    const { index, from, over, cant } = held;
    const isRefused = where === "here" && cant.length > 0;
    const to = where === "back" || isRefused ? from : where === "here" ? over : null;
    const { refused } = now;
    this.shown.set({
      ...now,
      laid: withCloth(laid, index, to),
      order: [...now.order.filter((each) => each !== index), ...(to === null ? [] : [index])],
      held: { ...held, isLetGo: true },
      refused: isRefused ? { count: refused.count + 1, squares: cant } : refused,
    });
    this.#sews = where === "tapped" && from === null && canBeSewn(this.blanket, laid, index);
    if (to !== from) this.#keep(laid);
    if (isRefused) this.#told.say(heldWords(this.blanket, laid, held));
    else if (this.#isOver) this.#tellSolved();
    else if (to !== from) this.#told.say(laidWords(this.blanket, this.shown.get().laid, index, to));
    return { to, isRefused };
  }

  /** Says where the held cloth is and whether it fits there. */
  tellHeld() {
    const { held, laid } = this.shown.get();
    if (held && !held.isLetGo) this.#told.say(heldWords(this.blanket, laid, held));
  }

  /** Says that the held cloth doesn't fit where it is, and keeps it held. */
  refuse() {
    const now = this.shown.get();
    if (!now.held) return;
    const { count } = now.refused;
    this.shown.set({ ...now, refused: { count: count + 1, squares: now.held.cant } });
    this.#told.say(heldWords(this.blanket, now.laid, now.held));
  }

  /** Has what's on its way be there at once. */
  land() {
    const now = this.shown.get();
    if (now.cutting > 0) return this.#cut(now.laid, now.cutting);
    if (!now.held?.isLetGo) return;
    if (this.#sews) return this.#sew(now.laid);
    const { index } = now.held;
    const cameDown = now.laid.corners[index] === null ? null : index;
    this.#show(now.laid, cameDown);
  }

  /** Lets go of what's held where it was, and has what's on its way be there at once. */
  putDown() {
    this.letGo("back");
    this.land();
  }

  /** Starts to cut the long cloth so many squares along, and says whether it could. It's in two once
   *  it has landed. */
  cut(along: number): boolean {
    if (this.#isOver) return false;
    this.putDown();
    const now = this.shown.get();
    if (this.blanket.twist?.is !== "scissors" || now.laid.cut > 0) return false;
    this.shown.set({ ...now, cutting: along });
    return true;
  }

  /** Takes the last change back. */
  undo() {
    if (this.#isOver) return;
    this.putDown();
    const before = this.#past.pop();
    if (before) this.#wentBack(before, "Taken back");
  }

  /** Puts everything back as it was before the first cloth. */
  startOver() {
    if (this.#isOver) return;
    this.putDown();
    this.#past.length = 0;
    this.#wentBack(nothingLaid(this.blanket), "Started over");
  }

  /** Ends the game if the cloths it began with had finished the blanket already. */
  look() {
    const { laid } = this.shown.get();
    if (this.#isOver || !isBlanketFinished(this.blanket, laid)) return;
    this.#isOver = true;
    this.#show(laid, null);
    this.#tellSolved();
  }

  #cut(laid: LaidCloths, along: number) {
    this.#show(withCut(laid, along), null);
    this.#keep(laid);
    this.#told.say(cutWords(this.blanket, along));
  }

  #sew(laid: LaidCloths) {
    this.#sews = false;
    this.#show(withoutCut(this.blanket, laid), null);
    this.#keep(laid);
    this.#told.say("Sewn back together");
  }

  #show(laid: LaidCloths, cameDown: number | null) {
    const now = this.shown.get();
    const [was, left] = [leftOn(this.blanket, now), stillToCome(this.blanket, laid)];
    const onBoard = laidOn(laid);
    const stayed = now.order.filter((index) => onBoard.includes(index));
    this.shown.set({
      ...now,
      laid,
      order: [...stayed, ...onBoard.filter((index) => !stayed.includes(index))],
      held: null,
      cutting: 0,
      change: { count: now.change.count + 1, was, now: left, laid: cameDown },
      isFinished: this.#isOver,
    });
  }

  #keep(before: LaidCloths) {
    const { laid } = this.shown.get();
    this.#past.push(before);
    this.#isOver = isBlanketFinished(this.blanket, laid);
    this.#tellLeft(laid);
  }

  #tellLeft(laid: LaidCloths) {
    this.hasBegun.set(this.#past.length > 0);
    const isBare = laid.cut === 0 && laid.corners.every((corner) => corner === null);
    this.#told.left(isBare ? null : laid);
  }

  #tellSolved() {
    this.#told.solved({ blanket: solvedBlanket(this.blanket, this.shown.get().laid) });
  }

  #wentBack(laid: LaidCloths, words: string) {
    this.#show(laid, null);
    this.#tellLeft(laid);
    this.#told.say(`${words}. ${toGoWords(this.blanket, laid)}`);
  }
}

/** A board where some cloths lie, and nothing moves. */
export function boardOf(blanket: Blanket, laid: LaidCloths): OnBoard {
  const left = stillToCome(blanket, laid);
  return {
    laid,
    order: laidOn(laid),
    held: null,
    cutting: 0,
    change: { count: 0, was: left, now: left, laid: null },
    refused: { count: 0, squares: [] },
    isFinished: isBlanketFinished(blanket, laid),
  };
}

/** How many cloths each square of a board shows that it still waits for. A cloth held over them
 *  counts, and one on its way doesn't yet. */
export function leftOn(blanket: Blanket, { laid, held }: OnBoard): (number | null)[] {
  if (!held) return stillToCome(blanket, laid);
  return stillToCome(blanket, withCloth(laid, held.index, held.isLetGo ? null : held.over));
}

function laidOn({ corners }: LaidCloths): number[] {
  return corners.flatMap((corner, index) => (corner === null ? [] : [index]));
}

function stepsTo(blanket: Blanket, left: LaidCloths | null): LaidCloths[] {
  if (!left) return [];
  let laid = nothingLaid(blanket);
  const steps: LaidCloths[] = [];
  if (left.cut > 0) {
    steps.push(laid);
    laid = withCut(laid, left.cut);
  }
  left.corners.forEach((corner, index) => {
    if (corner === null) return;
    steps.push(laid);
    laid = withCloth(laid, index, corner);
  });
  return steps;
}
