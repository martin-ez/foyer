import { type Handed, handsOnTo, type LetterOf, lettersOn } from "@foyer/shared";
import { holdMoving } from "../../design/stillness";
import { fingerHolds, pressTakes } from "../../frame/finger";
import { followPointers } from "../../frame/page-pointers";
import { takeFinger } from "../../frame/taken-finger";
import type { LetterBoard } from "./letter-board";
import { goesFrom, letterAt, type WordsLayout } from "./words-layout";

const takesHold = 7;

/** What a finger on a board needs of what's around it. */
export type FingeredWords = {
  board: LetterBoard;
  layout: () => WordsLayout;
  /** Whether a finger can move anything now. */
  isFree: () => boolean;
  /** Told once a finger let go of a letter somewhere else, with what the arrows carried before. */
  moved: (letter: LetterOf, before: Handed) => void;
};

/** Lets a finger or a mouse on `element` carry the letters of the board that it shows, until what it
 *  gives is called. The page never scrolls with it, and a letter that was carried isn't pressed. */
export function followLetterFingers(element: HTMLElement, fingered: FingeredWords): () => void {
  const { board, layout, isFree, moved: movedTo } = fingered;
  const { puzzle } = board;
  let end: ((isLetGo: boolean) => void) | null = null;
  let isSpent = false;

  const press = (event: PointerEvent) => {
    isSpent = false;
    if (event.button !== 0 || end || !isFree()) return;
    const { pointerId } = event;
    const from = { x: event.clientX, y: event.clientY };
    const { left, top } = element.getBoundingClientRect();
    const letters = lettersOn(puzzle, board.handed);
    const letter = letterAt(layout(), letters, { x: from.x - left, y: from.y - top });
    if (!letter || handsOnTo(puzzle, letter.word).length === 0) return;
    const { x, y } = board.motionOf(letter);
    let start = { x: 0, y: 0 };
    let giveBack: (() => void)[] | null = null;
    fingerHolds.set("sheet");
    const lift = () => {
      giveBack = [holdMoving(), takeFinger()];
      start = { x: x.value - from.x, y: y.value - from.y };
      board.takeHold(letter);
    };
    const moved = (now: PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      if (!giveBack) {
        if (Math.hypot(now.clientX - from.x, now.clientY - from.y) < takesHold) return;
        lift();
      }
      const at = { x: start.x + now.clientX, y: start.y + now.clientY };
      board.pull(at, goesFrom(puzzle, board.handed, layout(), letter, at));
    };
    const ended = (now: PointerEvent) => {
      if (now.pointerId === pointerId) end?.(now.type !== "pointercancel");
    };
    const stopHearing = followPointers({ moved, ended });
    end = (isLetGo) => {
      end = null;
      stopHearing();
      fingerHolds.set(null);
      if (!giveBack) return;
      for (const give of giveBack) give();
      isSpent = true;
      setTimeout(() => {
        isSpent = false;
      }, pressTakes);
      if (!isLetGo) return board.drop();
      const before = board.letGo();
      if (before) movedTo(letter, before);
    };
  };
  const stopsPress = (event: Event) => {
    if (!isSpent) return;
    isSpent = false;
    event.preventDefault();
    event.stopPropagation();
  };
  const stopsScroll = (event: Event) => {
    if (end) event.preventDefault();
  };
  element.addEventListener("pointerdown", press);
  element.addEventListener("click", stopsPress, true);
  element.addEventListener("touchmove", stopsScroll, { passive: false });
  return () => {
    end?.(false);
    element.removeEventListener("pointerdown", press);
    element.removeEventListener("click", stopsPress, true);
    element.removeEventListener("touchmove", stopsScroll);
  };
}
