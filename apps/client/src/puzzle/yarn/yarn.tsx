import {
  fewestSlides,
  makePuzzleOf,
  type Puzzle,
  puzzleKindOf,
  type Slide,
  writePuzzle,
} from "@foyer/shared";
import { BallOfYarn } from "../../design/yarn";
import type { Explained, Game } from "../game";
import { layBoard } from "./board-layout";
import { solvedWords, twistWords } from "./board-words";
import { fittingSlides, yarnOfDay } from "./kept-yarn";
import { PlayedBoard } from "./played-board";
import { PuzzleGame } from "./puzzle-game";
import { explainedTwist, rulesWith, type ShownExplained } from "./shown-how";
import { SmallBoard } from "./small-board";
import { EmptyBoard } from "./yarn-board";

/** Yarn: three yarns to untangle by sliding the rows and the columns of a board. */
export const yarn: Game<Puzzle, readonly Slide[], PuzzleGame> = {
  id: "yarn",
  name: "Yarn",
  asks: "Untangle the three yarns",
  hue: "plum",
  icon: "yarn",
  Picture: BallOfYarn,
  makePuzzle: makePuzzleOf,
  writePuzzle,
  readPuzzle: yarnOfDay,
  apartOn: (day) => {
    const { twist } = puzzleKindOf(day);
    if (!twist) return null;
    const { name } = twistWords[twist];
    return { above: name, afterDay: ` · ${name}`, isExplained: true };
  },
  explains: (day) => {
    const { twist } = puzzleKindOf(day);
    const rules = { name: "rules", says: rulesWith(twist).map(withBoard) } as const;
    return twist ? [rules, { name: twist, says: [withBoard(explainedTwist(twist))] }] : [rules];
  },
  play: (puzzle, slides, told) => new PuzzleGame(puzzle, slides ?? [], told),
  leftOf: fittingSlides,
  solvedWords: ({ slides = 0 }) => solvedWords(slides, fewestSlides),
  Board: PlayedBoard,
  EmptyBoard: ({ day, room }) => {
    const layout = layBoard(puzzleKindOf(day), room);
    return <EmptyBoard layout={layout} />;
  },
};

function withBoard({ name, says, shows }: ShownExplained): Explained {
  return { name, says, shows: (at) => <SmallBoard shows={shows} {...at} /> };
}
