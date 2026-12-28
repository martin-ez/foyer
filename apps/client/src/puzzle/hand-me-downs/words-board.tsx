import {
  handMeDownsKindOf,
  isNewWord,
  lettersOn,
  type WordBoard,
  type WordBoardName,
  wordBoard,
} from "@foyer/shared";
import { memo, type ReactNode, useLayoutEffect, useMemo, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { stylesFrom, useDesign } from "../../design/design";
import { Drawing, Path } from "../../design/drawing";
import { moveOnce, useMotionTo } from "../../design/motion";
import { type MovedLook, type Track, track } from "../../design/moved-look";
import { elementOf, MovedView } from "../../design/moved-view";
import { paces, puzzleBoard, puzzleWords } from "../../design/tokens";
import { onOwnLayer } from "../../design/views";
import { Words } from "../../design/words";
import { useStore } from "../../frame/store";
import type { Room } from "../game";
import { keyOf, type LetterBoard, type LetterMotion } from "./letter-board";
import { layWords, middleOfLetter, type WordLay, type WordsLayout } from "./words-layout";

/** The layout of a day's board, as large as there's room for on its page. */
export function useWordsLayout(
  name: WordBoardName,
  lengths: readonly number[],
  { width, height }: Room,
): WordsLayout {
  const { grow } = useDesign();
  const isWide = width > puzzleBoard.onPhone;
  const most = grow(isWide ? puzzleWords.letter.onWide : puzzleWords.letter.onPhone);
  const inside = Math.min(isWide ? width : width - 2 * puzzleWords.aside, puzzleWords.widest);
  return useLay(wordBoard(name), lengths, { width: inside, height }, most);
}

/** The layout of a board in a room of its own, with letters up to `most` tall. */
export function useLay(
  board: WordBoard,
  lengths: readonly number[],
  { width, height }: Room,
  most: number,
): WordsLayout {
  const key = lengths.join();
  return useMemo(
    () => layWords(board, key.split(",").map(Number), { width, height }, most),
    [board, key, width, height, most],
  );
}

/** A board as it's drawn: the arrows, and the letters, which move to their places over them. */
export function WordsBoard({ board, layout }: { board: LetterBoard; layout: WordsLayout }) {
  const { puzzle } = board;
  const { handed, held, last } = useStore(board.shown);
  const letters = useMemo(() => lettersOn(puzzle, handed), [puzzle, handed]);
  const tiles = letters.flatMap((held, word) => {
    const lay = layout.words[word] as WordLay;
    const isDone = isNewWord(puzzle, handed, word);
    return held.map((letter, place) => ({
      key: keyOf(letter),
      letter,
      at: middleOfLetter(lay, place, held.length),
      width: lay.letter,
      isHanded: letter.word !== word,
      isDone,
    }));
  });
  const heldKey = held && keyOf(held);
  const lastKey = last && keyOf(last);
  return (
    <View style={{ width: layout.width, height: layout.height }}>
      <Arrows layout={layout} />
      {tiles
        .sort((one, other) => one.key - other.key)
        .map(({ key, letter, at, width, isHanded, isDone }) => (
          <Tile
            key={key}
            says={(puzzle.words[letter.word]?.[letter.letter] ?? "").toUpperCase()}
            moves={board.motionOf(letter)}
            x={at.x}
            y={at.y}
            width={width}
            layout={layout}
            isHanded={isHanded}
            isDone={isDone && !isHanded}
            isHeld={key === heldKey}
            isLast={key === lastKey}
          />
        ))}
    </View>
  );
}

/** The arrows of a day's board, while its words aren't there yet. */
export function EmptyWords({ day, room }: { day: string; room: Room }) {
  const { board } = handMeDownsKindOf(day);
  const lengths = wordBoard(board)
    .rows.flat()
    .map(() => 0);
  const layout = useWordsLayout(board, lengths, room);
  return (
    <View style={{ width: layout.width, height: layout.height }}>
      <Arrows layout={layout} />
    </View>
  );
}

function Arrows({ layout: { width, height, arrows } }: { layout: WordsLayout }) {
  const { colours } = useDesign();
  const styles = useStyles();
  return (
    <View style={styles.arrows}>
      <Drawing width={width} height={height} box={[width, height]}>
        <Path d={arrows} stroke={colours.label} strokeWidth={puzzleWords.arrows.thick} />
      </Drawing>
    </View>
  );
}

const anywhere: Track = { at: [-10_000, 10_000], is: [-10_000, 10_000] };
const across: MovedLook = { translateX: anywhere };
const down: MovedLook = { translateY: anywhere };
const lifts: MovedLook = { scale: track(1, puzzleWords.held) };
const shows: MovedLook = { opacity: track(0, 1) };

const Tile = memo(function Tile({
  says,
  moves,
  x,
  y,
  width,
  layout,
  isHanded,
  isDone,
  isHeld,
  isLast,
}: {
  says: string;
  moves: LetterMotion;
  x: number;
  y: number;
  width: number;
  layout: WordsLayout;
  isHanded: boolean;
  isDone: boolean;
  isHeld: boolean;
  isLast: boolean;
}) {
  const styles = useStyles();
  const { colours } = useDesign();
  const tall = layout.letter;
  const size = Math.round(Math.min(width * 0.64, tall * 0.54));
  const laid = useRef<WordsLayout>(null);
  useLayoutEffect(() => {
    if (laid.current !== layout) {
      moves.x.set(x);
      moves.y.set(y);
    } else if (!isHeld) {
      moves.x.to(x, paces.letter);
      moves.y.to(y, paces.letter);
    }
    laid.current = layout;
  }, [moves, layout, isHeld, x, y]);
  const lifted = useMotionTo(isHeld ? 1 : 0, paces.letter);
  const handed = useMotionTo(isHanded ? 1 : 0, paces.fade);
  const done = useMotionTo(isDone ? 1 : 0, paces.fade);
  const box = { width, height: tall, borderRadius: Math.round(Math.min(width, tall) * 0.22) };
  const middle = { left: -width / 2, top: -tall / 2 };
  const isOver = isHeld || isLast;
  return (
    <MovedView motion={moves.x} look={across} style={[styles.place, isOver && styles.over]}>
      <MovedView motion={moves.y} look={down} style={styles.place}>
        <MovedView motion={lifted} look={lifts} style={[styles.place, middle, box]}>
          <Eased by={width} layout={layout} look={(share) => ({ widen: track(share, 1) })}>
            <MovedView
              motion={lifted}
              look={shows}
              style={[styles.whole, box, styles.shadow, isOver && onOwnLayer]}
            />
            <View style={[styles.whole, box, styles.tile]} />
            <MovedView motion={done} look={shows} style={[styles.whole, box, styles.done]} />
            <MovedView motion={handed} look={shows} style={[styles.whole, box, styles.handed]} />
          </Eased>
          <Eased by={size} layout={layout} look={(share) => ({ scale: track(share, 1) })}>
            <Words
              kind="letter"
              style={[
                styles.letter,
                { fontSize: size, lineHeight: tall },
                isHanded && { color: colours.onHandedLetter },
              ]}
            >
              {says}
            </Words>
          </Eased>
        </MovedView>
      </MovedView>
    </MovedView>
  );
});

function Eased({
  by,
  layout,
  look,
  children,
}: {
  by: number;
  layout: WordsLayout;
  look: (share: number) => MovedLook;
  children: ReactNode;
}) {
  const styles = useStyles();
  const view = useRef<HostInstance>(null);
  const before = useRef({ by, layout });
  const latest = useRef(look);
  latest.current = look;
  useLayoutEffect(() => {
    const { by: from, layout: laid } = before.current;
    before.current = { by, layout };
    if (from === by || laid !== layout || !view.current) return;
    moveOnce(elementOf(view.current), paces.letter, latest.current(from / by));
  }, [by, layout]);
  return (
    <View ref={view} style={styles.whole}>
      {children}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow }) => ({
  arrows: { position: "absolute", left: 0, top: 0, opacity: puzzleWords.arrows.shows },
  place: { position: "absolute", left: 0, top: 0 },
  over: { zIndex: 1 },
  whole: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  letter: { textAlign: "center" },
  tile: { backgroundColor: colours.square },
  done: { backgroundColor: colours.doneLetter },
  handed: { backgroundColor: colours.handedLetter },
  shadow: {
    boxShadow: `0 ${grow(10)}px ${grow(22)}px ${colours.letterShadow}, 0 ${grow(2)}px 0 ${colours.closeShadow}`,
  },
}));
