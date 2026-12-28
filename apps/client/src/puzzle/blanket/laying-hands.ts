import { type Cloth, clothsOf, placeOnBoard, sizeOfCloth } from "@foyer/shared";
import { drawnSquare } from "../../design/drawn-square";
import { Motion } from "../../design/motion";
import { paces } from "../../design/tokens";
import type { BlanketGame, LetGo } from "./blanket-game";
import { type BlanketLayout, middleOn, placeBeside } from "./board-layout";
import { CarriedCloth } from "./carried-cloth";

/** The hands of whoever makes a blanket, with a finger or with keys: what they do changes the game at
 *  once, and moves what they hold on the board. */
export class LayingHands {
  readonly carried = new CarriedCloth();
  /** How far the scissors are up the line they cut, from 0 to 1. */
  readonly snips = new Motion(0);
  readonly game: BlanketGame;
  readonly #layout: () => BlanketLayout;

  constructor(game: BlanketGame, layout: () => BlanketLayout) {
    this.game = game;
    this.#layout = layout;
  }

  /** Where everything lies now. */
  get layout(): BlanketLayout {
    return this.#layout();
  }

  /** Where a cloth is that nobody holds: its middle, and whether it's beside the board. */
  whereIs(index: number) {
    const { blanket, shown } = this.game;
    const { laid } = shown.get();
    const corner = laid.corners[index] ?? null;
    const at =
      corner === null
        ? placeBeside(this.layout, blanket, laid.cut, index)
        : middleOn(blanket, this.#cloth(index), corner);
    return { x: at.x, y: at.y, isBeside: corner === null };
  }

  /** Picks a cloth up with the keyboard, to hang over where it lies, or over the first squares of the
   *  board. */
  pickUp(index: number) {
    const { game } = this;
    game.putDown();
    const { isBeside, ...at } = this.whereIs(index);
    const corner = game.shown.get().laid.corners[index] ?? this.#firstCorner(index);
    if (game.isOver) return;
    this.carried.take(at, middleOn(game.blanket, this.#cloth(index), corner), isBeside);
    game.takeHold(index);
    game.holdOver(corner);
    game.tellHeld();
  }

  /** Moves the held cloth by a square with the keyboard, if that keeps it on the board. */
  nudge(right: number, down: number) {
    const { blanket, shown } = this.game;
    const { held } = shown.get();
    if (!held || held.isLetGo || held.over === null) return;
    const cloth = this.#cloth(held.index);
    const { width, height } = sizeOfCloth(cloth);
    const { x, y } = placeOnBoard(blanket, held.over);
    const to = { x: x + right, y: y + down };
    const isOn =
      Math.min(to.x, to.y) >= 0 && to.x + width <= blanket.size && to.y + height <= blanket.size;
    if (!isOn) return;
    const corner = to.y * blanket.size + to.x;
    this.game.holdOver(corner);
    this.carried.hover(middleOn(blanket, cloth, corner));
    this.game.tellHeld();
  }

  /** Lays the held cloth with the keyboard, or keeps holding it where it doesn't fit. */
  layDown() {
    const { held } = this.game.shown.get();
    if (!held || held.isLetGo) return;
    if (held.cant.length > 0) this.game.refuse();
    else this.letGo("here");
  }

  /** Puts a cloth of the board beside it, or sews a part of the long one back. */
  putAway(index: number) {
    const { game } = this;
    game.putDown();
    const { isBeside, ...at } = this.whereIs(index);
    if (game.isOver) return;
    this.carried.take(at, at, isBeside);
    game.takeHold(index);
    this.letGo("tapped");
  }

  /** Lets go of the held cloth, which goes to where it lies from then on. */
  letGo(where: LetGo) {
    const { game } = this;
    const { held } = game.shown.get();
    if (!held || held.isLetGo) return;
    const { index } = held;
    const { to, isRefused } = game.letGo(where);
    const { isBeside, ...at } = this.whereIs(index);
    const isBack = isRefused || where === "back";
    const pace = to === null ? paces.putBeside : isBack ? paces.returnCloth : paces.layCloth;
    this.carried.go(at, isBeside, pace, () => {
      if (game.shown.get().held?.index === index) game.land();
    });
  }

  /** Cuts the long cloth so many squares along. */
  cut(along: number) {
    this.snips.set(0);
    if (!this.game.cut(along)) return;
    this.snips.to(1, paces.snip, () => {
      if (this.game.shown.get().cutting === along) this.game.land();
      this.snips.set(0);
    });
  }

  #cloth(index: number): Cloth {
    const { blanket, shown } = this.game;
    return clothsOf(blanket, shown.get().laid.cut)[index] as Cloth;
  }

  #firstCorner(index: number): number {
    const { size } = this.game.blanket;
    const { board } = this.layout;
    const { width, height } = sizeOfCloth(this.#cloth(index));
    const x = Math.min(board.x / drawnSquare, size - width);
    const y = Math.min(board.y / drawnSquare, size - height);
    return y * size + x;
  }
}
