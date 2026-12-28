import {
  type Handed,
  handedFrom,
  handsOnTo,
  type LetterOf,
  lettersOn,
  listed,
  readWord,
  wordBoard,
} from "@foyer/shared";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import {
  type AccessibilityActionEvent,
  type HostInstance,
  Pressable,
  Text,
  View,
  type ViewProps,
} from "react-native";
import { stylesFrom } from "../../design/design";
import { focusOn } from "../../design/focus";
import { elementOf } from "../../design/moved-view";
import { leavesMoves, onlySpoken, saidAsPicture, saidIn } from "../../design/views";
import { Words } from "../../design/words";
import type { Key } from "../../frame/key";
import { useStore } from "../../frame/store";
import { useBoardKeys } from "../board-keys";
import type { BoardProps } from "../game";
import { letterWords, wordWords } from "./board-words";
import type { HandMeDownsPlay } from "./hand-me-downs-play";
import { isSame, keyOf, LetterBoard, letterOf } from "./letter-board";
import { followLetterFingers } from "./letter-fingers";
import { useWordsLayout, WordsBoard } from "./words-board";
import {
  goesOnTo,
  lengthsOf,
  middleOfLetter,
  type WordLay,
  type WordsLayout,
} from "./words-layout";

/** The board on the page of Hand-me-downs, which someone plays, or only looks at. One that was
 *  solved on another device looks as it did there. */
export function PlayedWords({
  name,
  play,
  isPlayed,
  solved,
  room,
  takesFocus,
}: BoardProps<HandMeDownsPlay>) {
  const around = useRef<HostInstance>(null);
  const { puzzle } = play.board;
  const layout = useWordsLayout(puzzle.board, lengthsOf(puzzle, wordBoard(puzzle.board)), room);
  const board = useMemo(() => {
    const kept = solved?.handMeDowns;
    const handed = kept ? handedFrom(puzzle, kept) : null;
    return handed && !isSame(handed, play.board.handed)
      ? new LetterBoard(puzzle, handed)
      : play.board;
  }, [play, puzzle, solved]);
  const size = { width: layout.width, height: layout.height };
  return (
    <View
      ref={around}
      {...(isPlayed ? {} : saidAsPicture(readAll(board)))}
      style={[size, isPlayed ? leavesMoves : null]}
    >
      <View aria-hidden style={size}>
        <WordsBoard board={board} layout={layout} />
      </View>
      {isPlayed ? (
        <LettersToHand
          name={name}
          play={play}
          layout={layout}
          around={around}
          takesFocus={takesFocus}
        />
      ) : null}
    </View>
  );
}

const moves = [
  { name: "left", label: "Move it left", by: -1 },
  { name: "right", label: "Move it right", by: 1 },
] as const;

function LettersToHand({
  name,
  play,
  layout,
  around,
  takesFocus,
}: {
  name: string;
  play: HandMeDownsPlay;
  layout: WordsLayout;
  around: RefObject<HostInstance | null>;
  takesFocus: boolean;
}) {
  const { board } = play;
  const { puzzle } = board;
  const styles = useStyles();
  const { handed } = useStore(board.shown);
  const letters = useMemo(() => lettersOn(puzzle, handed), [puzzle, handed]);
  const each = letters.flat().filter(({ word }) => handsOnTo(puzzle, word).length > 0);
  const [at, setAt] = useState<number | null>(null);
  const buttons = useRef(new Map<number, HostInstance>());
  const laid = useRef(layout);
  laid.current = layout;
  useEffect(() => {
    if (!around.current) return;
    return followLetterFingers(elementOf(around.current), {
      board,
      layout: () => laid.current,
      isFree: () => !play.isOver,
      moved: (letter, before) => play.moved(letter, before),
    });
  }, [around, board, play]);
  const [firstKey] = each.map(keyOf);
  const starts = useRef(takesFocus ? firstKey : undefined);
  useEffect(() => {
    const first = buttons.current.get(starts.current ?? -1);
    if (first) focusOn(elementOf(first));
  }, []);
  const press = (letter: LetterOf) => {
    const now: Handed = board.handed;
    play.hand(letter, goesOnTo(puzzle, now, layout, letter));
  };
  const hear = ({ key, altKey, ctrlKey, metaKey, shiftKey, repeat }: Key): number | null => {
    if (altKey || ctrlKey || metaKey || play.isOver) return null;
    if (key === "Tab") {
      const from = each.findIndex((letter) => keyOf(letter) === at);
      const next = each[at === null ? 0 : from + (shiftKey ? -1 : 1)];
      if (!next) return null;
      setAt(keyOf(next));
      return keyOf(next);
    }
    if (at === null || shiftKey) return null;
    const letter = letterOf(at);
    if (key === "Enter") {
      if (!repeat) press(letter);
      return at;
    }
    const by = { ArrowLeft: -1, ArrowRight: 1 }[key] as 1 | -1 | undefined;
    if (!by || isHome(letters, letter)) return null;
    play.moveAlong(letter, by);
    return at;
  };
  const ringed = useBoardKeys(buttons, around, hear);
  return (
    <View
      role={"group" as ViewProps["role"]}
      aria-label={`${name}. Enter hands a letter on, and the left and right arrows move it`}
      style={styles.over}
    >
      {letters.flatMap((held, word) => {
        const lay = layout.words[word] as WordLay;
        const top = lay.y - layout.letter / 2;
        return [
          <SaidWord
            key={puzzle.words[word]}
            {...wordWords(puzzle, handed, word)}
            language={puzzle.language}
            at={{ left: lay.x - lay.width / 2, top }}
          />,
          ...held.flatMap((letter, place) => {
            if (handsOnTo(puzzle, letter.word).length === 0) return [];
            const key = keyOf(letter);
            const { x } = middleOfLetter(lay, place, held.length);
            const box = { left: x - lay.letter / 2, top, width: lay.letter, height: layout.letter };
            return [
              <Pressable
                key={key}
                ref={(view) => {
                  if (view) buttons.current.set(key, view);
                  return () => void buttons.current.delete(key);
                }}
                role="button"
                aria-label={letterWords(puzzle, handed, letter)}
                onPress={() => press(letter)}
                onFocus={() => setAt(key)}
                accessibilityActions={letter.word === word ? [] : moves}
                onAccessibilityAction={({ nativeEvent }: AccessibilityActionEvent) => {
                  const move = moves.find(({ name }) => name === nativeEvent.actionName);
                  if (move) play.moveAlong(letter, move.by);
                }}
                style={[styles.letter, box, ringed === key && styles.ringed]}
              />,
            ];
          }),
        ];
      })}
    </View>
  );
}

function SaidWord({
  which,
  reads,
  says,
  language,
  at,
}: ReturnType<typeof wordWords> & { language: string; at: { left: number; top: number } }) {
  return (
    <Words kind="letter" style={[onlySpoken, at]}>
      {which}
      <Text {...saidIn(language)}>{reads}</Text>
      {says}
    </Words>
  );
}

function isHome(letters: readonly (readonly LetterOf[])[], letter: LetterOf): boolean {
  return letters[letter.word]?.some((one) => keyOf(one) === keyOf(letter)) ?? false;
}

function readAll({ puzzle, handed }: LetterBoard): string {
  return `The words, each a new one: ${listed(puzzle.words.map((_, word) => readWord(puzzle, handed, word)))}`;
}

const useStyles = stylesFrom(({ colours, lines, radii }) => ({
  over: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  letter: { position: "absolute", borderRadius: radii.field },
  ringed: { borderWidth: lines.focus, borderColor: colours.focus },
}));
