import { useWindowDimensions } from "react-native";
import { useDesign } from "../design/design";
import { puzzleBoard, puzzleColumns } from "../design/tokens";
import { useColumn } from "../frame/column";
import { type BoardLayout, layBoard } from "./board-layout";

/** How the puzzle's page is laid out where it's shown: whether what it says stands beside the board,
 *  and the board, as large as there's room for, while someone plays and once it's solved. */
export type BoardRoom = { isWide: boolean; played: BoardLayout; solved: BoardLayout };

/** The room there is for a board of `size` rows and columns on the page that a view is on. */
export function useBoardRoom(size: number): BoardRoom {
  const column = useColumn();
  const screen = useWindowDimensions();
  const { beside, edges, grow, sizes } = useDesign();
  const width = column?.width ?? screen.width;
  const height = (column?.height ?? screen.height) - edges.top - sizes.bar - sizes.underBar;
  const inside = column ? width - 2 * beside.aroundWords : width - 2 * puzzleBoard.aside;
  const isWide = column !== null && inside >= grow(puzzleColumns.from);
  const ownColumn = Math.min(inside, grow(puzzleColumns.widest)) - besideBoard(grow);
  const most = column ? puzzleBoard.onWide : puzzleBoard.onPhone;
  const above = grow(puzzleBoard.twist + puzzleBoard.underTwist + puzzleBoard.under);
  const played = Math.min(inside, most, height - above - edges.bottom);
  const solved = isWide
    ? Math.min(ownColumn, puzzleBoard.onWide, height - beside.edge)
    : Math.min(inside, column ? puzzleBoard.solvedAlone : puzzleBoard.onPhone);
  return { isWide, played: layBoard({ size }, played), solved: layBoard({ size }, solved) };
}

function besideBoard(grow: (size: number) => number): number {
  return grow(puzzleColumns.said + puzzleColumns.between);
}
