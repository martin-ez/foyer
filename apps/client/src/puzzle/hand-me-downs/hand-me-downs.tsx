import { type Handed, type HandMeDowns, writeHandMeDowns } from "@foyer/shared";
import { HandedTiles } from "../../design/letter-tiles";
import type { Game } from "../game";
import { languageWords, solvedWords } from "./board-words";
import { Example } from "./example";
import { HandMeDownsPlay } from "./hand-me-downs-play";
import { fittingLetters, makeWithWords, wordsOfDay } from "./kept-words";
import { PlayedWords } from "./played-words";
import { EmptyWords } from "./words-board";

/** Hand-me-downs: words that each hand a letter on to the next, until every one is a new word. */
export const handMeDowns: Game<HandMeDowns, Handed, HandMeDownsPlay> = {
  id: "hand-me-downs",
  name: "Hand-me-downs",
  asks: "Make every word a new one",
  hue: "teal",
  icon: "words",
  Picture: HandedTiles,
  makePuzzle: makeWithWords,
  writePuzzle: writeHandMeDowns,
  readPuzzle: wordsOfDay,
  apartOn: languageWords,
  explains: () => [
    {
      name: "hand-me-downs",
      says: [
        {
          name: "Every arrow carries one letter",
          says: "From one word to the next. Drag a letter along, or tap it.",
        },
        { name: "Drop it where it fits", says: "The other letters stay in order." },
        {
          name: "Every word becomes a new one",
          says: "A letter that was handed over stays where it is.",
        },
      ],
      Example,
    },
  ],
  play: (puzzle, left, told) => new HandMeDownsPlay(puzzle, left, told),
  leftOf: fittingLetters,
  solvedWords: (_, day) => solvedWords(day),
  Board: PlayedWords,
  EmptyBoard: EmptyWords,
};
