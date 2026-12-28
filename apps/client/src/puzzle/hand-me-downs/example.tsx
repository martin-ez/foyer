import { type HandMeDowns, handOn, nothingHanded, wordBoard } from "@foyer/shared";
import { useEffect, useMemo } from "react";
import { View } from "react-native";
import { useDesign } from "../../design/design";
import { movesAreInstant } from "../../design/reduced-motion";
import { letterWaits, puzzleWords } from "../../design/tokens";
import { useBoardRoom } from "../board-room";
import { LetterBoard } from "./letter-board";
import { useLay, WordsBoard } from "./words-board";
import { lengthsOf } from "./words-layout";

const shown: HandMeDowns = {
  board: "line of three",
  language: "en",
  words: ["plan", "pool", "mist"],
  becomes: [["pan"], ["poll"], ["moist"]],
};
const start = nothingHanded(shown);
const first = handOn(shown, start, { word: 0, letter: 1 }, 1, 2);
const both = handOn(shown, first, { word: 1, letter: 2 }, 2, 1);
const goes = [
  { handed: start, last: null, stays: letterWaits.between },
  { handed: first, last: { word: 0, letter: 1 }, stays: letterWaits.between },
  { handed: both, last: { word: 1, letter: 2 }, stays: letterWaits.done },
] as const;

const lengths = lengthsOf(shown, wordBoard(shown.board));

/** Three words that hand their letters on by themselves, over and over, to show how to play. With
 *  reduced motion they stand still, as they are at the end. */
export function Example({ isWide }: { isWide: boolean }) {
  const { grow, spacing } = useDesign();
  const { solved } = useBoardRoom();
  const size = isWide ? puzzleWords.example.onWide : puzzleWords.example.onPhone;
  const room = {
    width: Math.min(grow(size.width), solved.width - 2 * spacing.page),
    height: Number.POSITIVE_INFINITY,
  };
  const layout = useLay(wordBoard(shown.board), lengths, room, grow(size.letter));
  const board = useMemo(() => new LetterBoard(shown), []);
  useEffect(() => playByItself(board), [board]);
  return (
    <View aria-hidden>
      <WordsBoard board={board} layout={layout} />
    </View>
  );
}

function playByItself(board: LetterBoard) {
  if (movesAreInstant()) return board.show(both);
  board.show(start);
  let next = 1;
  const go = () => {
    const { handed, last, stays } = goes[next] ?? goes[0];
    board.show(handed, last);
    next = (next + 1) % goes.length;
    timer = setTimeout(go, stays);
  };
  let timer = setTimeout(go, letterWaits.first);
  return () => clearTimeout(timer);
}
