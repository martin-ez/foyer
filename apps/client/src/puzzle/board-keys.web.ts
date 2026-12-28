import { type RefObject, useEffect, useRef } from "react";
import type { HostInstance } from "react-native";
import { focusOn } from "../design/focus";
import { elementOf } from "../design/moved-view";
import type { Key } from "../frame/key";

/** Has a board do what `press` does with the keys pressed while one of its squares has the focus.
 *  `press` gives the square to go to, or null when it did nothing with the key. Gives which square to
 *  draw a ring around, which is none in a browser: it rings what has the focus, and moves it with
 *  Tab. */
export function useBoardKeys(
  squares: RefObject<ReadonlyMap<number, HostInstance>>,
  board: RefObject<HostInstance | null>,
  press: (key: Key) => number | null,
  _tab?: (by: 1 | -1) => number | null,
): number | null {
  const latest = useRef(press);
  latest.current = press;
  useEffect(() => {
    const element = board.current && elementOf(board.current);
    const pressed = (event: KeyboardEvent) => {
      const to = latest.current(event);
      if (to === null) return;
      event.preventDefault();
      event.stopPropagation();
      const square = squares.current.get(to);
      if (square) focusOn(elementOf(square));
    };
    element?.addEventListener("keydown", pressed);
    return () => element?.removeEventListener("keydown", pressed);
  }, [squares, board]);
  return null;
}
