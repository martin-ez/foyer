import {
  type Blanket,
  blanketKindOf,
  type LaidCloths,
  makeBlanketOf,
  writeBlanket,
} from "@foyer/shared";
import { BlanketPicture } from "../../design/cloth";
import type { Explained, Game } from "../game";
import { BlanketGame } from "./blanket-game";
import { finishedWords, twistWords } from "./board-words";
import { blanketOfDay, fittingCloths } from "./kept-blanket";
import { EmptyBlanket, PlayedBlanket } from "./played-blanket";
import { explainedTwist, rulesWith, type ShownExplained } from "./shown-how";
import { SmallBlanket } from "./small-blanket";

/** Blanket: cloths to lay on a board, whose numbers say how many go on each square. */
export const blanket: Game<Blanket, LaidCloths, BlanketGame> = {
  id: "blanket",
  name: "Blanket",
  asks: "Lay every cloth in its place",
  hue: "ochre",
  icon: "blanket",
  Picture: BlanketPicture,
  makePuzzle: makeBlanketOf,
  writePuzzle: writeBlanket,
  readPuzzle: blanketOfDay,
  apartOn: (day) => {
    const { twist } = blanketKindOf(day);
    if (!twist) return null;
    const { name } = twistWords[twist];
    return { above: name, afterDay: ` · ${name}`, isExplained: true };
  },
  explains: (day) => {
    const { twist } = blanketKindOf(day);
    const rules = { name: "blanket", says: rulesWith(twist).map(withBoard) } as const;
    if (!twist) return [rules];
    return [rules, { name: `blanket-${twist}`, says: [withBoard(explainedTwist(twist))] }];
  },
  play: (puzzle, laid, told) => new BlanketGame(puzzle, laid, told),
  leftOf: fittingCloths,
  solvedWords: () => finishedWords,
  Board: PlayedBlanket,
  EmptyBoard: ({ day, room }) => {
    const { size, cloths, twist } = blanketKindOf(day);
    const lays = twist === "scissors" ? { cloths: cloths - 2, long: 1 } : { cloths, long: 0 };
    return <EmptyBlanket lays={{ size, ...lays }} room={room} />;
  },
};

function withBoard({ name, says, shows }: ShownExplained): Explained {
  return { name, says, shows: (at) => <SmallBlanket shows={shows} {...at} /> };
}
