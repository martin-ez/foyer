import { lineOf } from "@foyer/shared";
import { holdMoving } from "../../design/stillness";
import { fingerHolds } from "../../frame/finger";
import { followPointers } from "../../frame/page-pointers";
import { takeFinger } from "../../frame/taken-finger";
import { type BoardLayout, squareUnder } from "./board-layout";
import type { SlidingBoard } from "./sliding-board";

const takesHold = 6;

/** What a finger on a board needs of what's around it. */
export type FingeredBoard = {
  board: SlidingBoard;
  layout: () => BoardLayout;
  /** Whether a finger can slide anything now. */
  isFree: () => boolean;
  /** Told of the square a finger comes down on. */
  touched: (square: number) => void;
  /** Told once a finger let go of what it slid to another place. */
  slid: () => void;
};

/** Lets a finger or a mouse on `element` slide the rows and the columns of the board that it shows,
 *  until what it gives is called. The page never scrolls with it. */
export function followBoardFingers(element: HTMLElement, fingered: FingeredBoard): () => void {
  const { board, layout, isFree, touched, slid } = fingered;
  let end: ((isLetGo: boolean) => void) | null = null;

  const press = (event: PointerEvent) => {
    if (event.button !== 0 || end || !isFree()) return;
    const { pointerId } = event;
    const from = { x: event.clientX, y: event.clientY };
    const { left, top } = element.getBoundingClientRect();
    const square = squareUnder(layout(), { x: from.x - left, y: from.y - top });
    if (square === null) return;
    touched(square);
    board.land();
    let axis: "row" | "column" | null = null;
    const giveBack = [holdMoving(), takeFinger()];
    fingerHolds.set("sheet");
    const moved = (now: PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      const by = { row: now.clientX - from.x, column: now.clientY - from.y };
      if (axis === null) {
        const far = Math.max(Math.abs(by.row), Math.abs(by.column));
        if (far < takesHold) return;
        axis = Math.abs(by.column) > Math.abs(by.row) ? "column" : "row";
        board.takeHold(axis, lineOf(board.puzzle, square, axis));
      }
      board.pull(by[axis] / layout().side);
    };
    const ended = (now: PointerEvent) => {
      if (now.pointerId === pointerId) end?.(now.type !== "pointercancel");
    };
    const stopHearing = followPointers({ moved, ended });
    end = (isLetGo) => {
      end = null;
      stopHearing();
      for (const give of giveBack) give();
      fingerHolds.set(null);
      if (axis === null) return;
      if (!isLetGo) board.drop();
      else if (board.letGo()) slid();
    };
  };
  const stopsScroll = (event: Event) => {
    if (end) event.preventDefault();
  };
  element.addEventListener("pointerdown", press);
  element.addEventListener("touchmove", stopsScroll, { passive: false });
  return () => {
    end?.(false);
    element.removeEventListener("pointerdown", press);
    element.removeEventListener("touchmove", stopsScroll);
  };
}
