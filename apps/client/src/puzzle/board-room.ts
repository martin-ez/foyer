import { useWindowDimensions } from "react-native";
import { useDesign } from "../design/design";
import { puzzleBoard, puzzleColumns } from "../design/tokens";
import { useColumn } from "../frame/column";
import type { PageRoom } from "./game";

/** How a game's page is laid out where it's shown: whether what it says stands beside the board, and
 *  the room there is for the board while someone plays and once it's solved. */
export type BoardRoom = { isWide: boolean; played: PageRoom; solved: PageRoom };

/** The room there is for a board on the page that a view is on. */
export function useBoardRoom(): BoardRoom {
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
  const played = {
    width: Math.min(inside, most),
    height: height - above - edges.bottom,
    across: inside,
  };
  const alone = Math.min(inside, column ? puzzleBoard.solvedAlone : puzzleBoard.onPhone);
  const solved = isWide
    ? {
        width: Math.min(ownColumn, puzzleBoard.onWide),
        height: height - beside.edge,
        across: ownColumn,
      }
    : { width: alone, height: Math.max(alone, played.height), across: alone };
  return { isWide, played, solved };
}

function besideBoard(grow: (size: number) => number): number {
  return grow(puzzleColumns.said + puzzleColumns.between);
}
