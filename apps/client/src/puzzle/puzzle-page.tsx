import {
  explainOnce,
  fewestSlides,
  puzzleColour,
  puzzleKindOf,
  puzzleName,
  type Twist,
} from "@foyer/shared";
import { type RefObject, use, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type HostInstance, View } from "react-native";
import { PictureButton } from "../design/button";
import { stylesFrom } from "../design/design";
import { Entering } from "../design/entering";
import { focusOn, hasFocusIn } from "../design/focus";
import type { Mark } from "../design/mark";
import { moveOnce } from "../design/motion";
import { type MovedLook, track } from "../design/moved-look";
import { elementOf } from "../design/moved-view";
import { ItemDab } from "../design/paint";
import { Picture } from "../design/picture";
import { keepStill } from "../design/still-screen";
import { paces, puzzleBoard, puzzleColumns } from "../design/tokens";
import { fromCorner, onlySpoken } from "../design/views";
import { Words } from "../design/words";
import { useOpenThing } from "../frame/open-things";
import { ItemTitle, Page } from "../frame/paper-page";
import { PagePartsContext } from "../frame/parts";
import { useStore } from "../frame/store";
import { DayOfQuilt } from "../habits/day-of-quilt";
import { KeptUp } from "../habits/kept-up";
import { quiltDay } from "../habits/quilt-at";
import { Quilt } from "../habits/quilt-view";
import { useClock } from "../household/clock";
import { longDayWords } from "../household/date-words";
import { useHousehold, useRead, useView } from "../household/household-context";
import { useBoardRoom } from "./board-room";
import { solvedWords, twistWords } from "./board-words";
import { Instructions } from "./instructions";
import { PlayedBoard } from "./played-board";
import type { PuzzleGame } from "./puzzle-game";
import { explainedTwist, rulesWith } from "./shown-how";
import { useGameOf, usePuzzleOf } from "./use-game";
import { EmptyBoard } from "./yarn-board";

/** The page of the daily puzzle. While someone plays, only its board is there. Before that, it says
 *  how to play, once, and what the day's twist asks for the first time it comes. Once the puzzle is
 *  solved, it says how many slides that took, and shows the days in a row and the quilt. */
export function PuzzlePage() {
  const id = useView((view) => view.puzzle?.id ?? null);
  return id === null ? null : <PageOfPuzzle id={id} />;
}

/** What the page shows: how to play, or only the day's twist, before someone plays, the same again
 *  for whoever asks, the board alone, or the board as it was solved. */
type Shows = "rules" | "twist" | "help" | "play" | "solved";

const mark: Mark = { kind: "icon", icon: "puzzle" };
const nothing: readonly string[] = [];

function PageOfPuzzle({ id }: { id: string }) {
  const { today } = useClock();
  const [day, setDay] = useState(today);
  const { size, twist } = puzzleKindOf(day);
  const explaining = useExplaining(id, twist);
  const box = useRef<HostInstance>(null);
  const glide = useGlide(box);
  const puzzle = usePuzzleOf(day);
  const { game, board, solved, isNew } = useGameOf(id, day, {
    puzzle,
    isPlayed: explaining.shows === null,
    beforeEnd: glide.from,
  });
  const isSolved = solved !== null;
  const shows: Shows =
    explaining.shows === "help" || !isSolved ? (explaining.shows ?? "play") : "solved";
  const isPlayed = shows === "play";
  const room = useBoardRoom(size);
  const styles = useStyles();
  useLayoutEffect(() => glide.to(shows === "solved"), [glide, shows]);
  useDayAfter(today, () => {
    if (isSolved) setDay(today);
  });

  const isBeside = room.isWide && !isPlayed;
  const layout = isPlayed ? room.played : room.solved;
  const says = solved ? (
    <SaysSolved id={id} day={day} slides={solved.slides} isNew={isNew} />
  ) : null;
  return (
    <Page
      name={puzzleName}
      paint={null}
      isWhole
      isStill={isPlayed}
      behind={isPlayed ? null : <ItemDab seed={id} hue={puzzleColour} done={isSolved} />}
      end={
        <PictureButton
          label="How to play"
          aria-expanded={shows === "help"}
          onPress={() => {
            if (shows === "rules" || shows === "twist") explaining.start();
            else if (shows === "help") explaining.leave();
            else explaining.ask();
          }}
        >
          <Picture icon="help" size={24} tone="strong" />
        </PictureButton>
      }
    >
      <View style={isPlayed ? styles.played : [styles.atRest, isBeside && styles.beside]}>
        <View key="title" style={isBeside ? styles.said : null}>
          {isPlayed ? (
            <TitleAsPlayed twist={twist} />
          ) : (
            <>
              <ItemTitle name={puzzleName} hue={puzzleColour} mark={mark} />
              <Words kind="facts" style={styles.day}>
                {longDayWords(day)}
                {twist && (shows === "help" || shows === "solved")
                  ? ` · ${twistWords[twist].name}`
                  : ""}
              </Words>
              {isBeside && shows === "solved" ? says : null}
            </>
          )}
        </View>
        {isPlayed || shows === "solved" ? (
          <View key="board" style={isPlayed ? null : [styles.solved, isBeside && styles.first]}>
            {board ? (
              <View style={[styles.board, fromCorner]} ref={box}>
                <PlayedBoard
                  board={board}
                  layout={layout}
                  game={isPlayed ? game : null}
                  isSolved={!isPlayed}
                  takesFocus={explaining.wasLeft}
                />
              </View>
            ) : (
              <View style={{ width: layout.width, height: layout.width }}>
                <EmptyBoard layout={layout} />
              </View>
            )}
          </View>
        ) : (
          <Instructions
            key="instructions"
            explained={shows === "twist" && twist ? [explainedTwist(twist)] : rulesWith(twist)}
            isWide={isBeside}
            goesOn={shows === "help" ? "Back to the puzzle" : "Start"}
            onGoOn={shows === "help" ? explaining.leave : explaining.start}
          />
        )}
        {isPlayed ? (
          <View key="under" style={styles.under}>
            {game && !game.isOver ? <TakesBack game={game} /> : null}
          </View>
        ) : shows === "solved" && !isBeside ? (
          <View key="says">{says}</View>
        ) : null}
      </View>
    </Page>
  );
}

/** What's to be explained before someone plays, once each, and what they ask for again. */
function useExplaining(id: string, twist: Twist["is"] | null) {
  const household = useHousehold();
  const [isAsked, setAsked] = useState(false);
  const [wasLeft, setLeft] = useState(false);
  const known = useView((view) => view.item(id)?.habit?.puzzle?.explained ?? nothing);
  const leave = () => {
    setLeft(true);
    setAsked(false);
  };
  useOpenThing("layer", isAsked, leave);
  const wanted = (["rules", ...(twist ? [twist] : [])] as const).filter(
    (name) => !known.includes(name),
  );
  const shows: Exclude<Shows, "play" | "solved"> | null = isAsked
    ? "help"
    : wanted[0] === undefined
      ? null
      : wanted[0] === "rules"
        ? "rules"
        : "twist";
  return {
    shows,
    /** Whether someone just went on from what was explained, to the board. */
    wasLeft,
    ask: () => setAsked(true),
    leave,
    start: () => {
      setLeft(true);
      household.make(...wanted.map((name) => explainOnce(id, name)));
    },
  };
}

/** Moves the board from where someone played it to its place on the page, once it's solved. */
function useGlide(box: RefObject<HostInstance | null>) {
  const parts = use(PagePartsContext);
  const before = useRef<{ lay: DOMRect; hadFocus: boolean } | null>(null);
  return useMemo(
    () => ({
      from: () => {
        if (!box.current) return;
        const element = elementOf(box.current);
        before.current = { lay: element.getBoundingClientRect(), hadFocus: hasFocusIn(element) };
        keepStill(element);
      },
      to: (isSolved: boolean) => {
        const from = before.current;
        if (!isSolved || !from || !box.current) return;
        before.current = null;
        if (from.hadFocus) focusOn(parts.heading);
        const element = elementOf(box.current);
        const lay = element.getBoundingClientRect();
        moveOnce(element, paces.glide, {
          translateX: track(from.lay.left - lay.left, 0),
          translateY: track(from.lay.top - lay.top, 0),
          scale: track(from.lay.width / lay.width, 1),
        });
      },
    }),
    [box, parts],
  );
}

/** Calls `changed` each time another day has come. */
function useDayAfter(today: string, changed: () => void) {
  const latest = useRef(changed);
  latest.current = changed;
  const before = useRef(today);
  useEffect(() => {
    if (before.current === today) return;
    before.current = today;
    latest.current();
  }, [today]);
}

function TitleAsPlayed({ twist }: { twist: Twist["is"] | null }) {
  const parts = use(PagePartsContext);
  const styles = useStyles();
  return (
    <View style={styles.twist}>
      <View
        ref={(view) => {
          parts.heading = view && elementOf(view);
        }}
        role="heading"
        aria-level={1}
        tabIndex={-1}
        style={onlySpoken}
      >
        <Words kind="facts">{puzzleName}</Words>
      </View>
      {twist ? <Words kind="facts">{twistWords[twist].name}</Words> : null}
    </View>
  );
}

const comes: MovedLook = { opacity: track(0, 1) };

function TakesBack({ game }: { game: PuzzleGame }) {
  const styles = useStyles();
  const hasSlid = useRead(game.board.shown, ({ count }) => count > 0);
  if (!hasSlid) return null;
  return (
    <Entering look={comes} pace={paces.fade} style={styles.takesBack}>
      <PictureButton label="Undo" onPress={() => game.undo()}>
        <Picture icon="undo" size={22} line="itemIcon" tone="strong" />
      </PictureButton>
      <PictureButton label="Start over" onPress={() => game.startOver()}>
        <Picture icon="startOver" size={22} line="itemIcon" tone="strong" />
      </PictureButton>
    </Entering>
  );
}

const comesAfter: MovedLook = { opacity: { at: [0, 0.4, 1], is: [0, 0, 1] } };

function SaysSolved({
  id,
  day,
  slides,
  isNew,
}: {
  id: string;
  day: string;
  slides: number;
  /** Whether it was solved just now, for this to come in after the board. */
  isNew: boolean;
}) {
  const { today } = useClock();
  const styles = useStyles();
  const outlined = useStore(quiltDay) ?? today;
  const wasSolved = useView((view) =>
    view.ticksOf(id).some(({ occurrence }) => occurrence === outlined),
  );
  const said = (
    <>
      <View style={styles.result}>
        <Words kind="heading">{solvedWords(slides, fewestSlides)}</Words>
        <Words kind="facts">
          {day === today ? "There’s a new one tomorrow." : "There’s a new one today."}
        </Words>
      </View>
      <KeptUp id={id} hue={puzzleColour} />
      <Quilt label="The puzzle in the quilt" only={id} />
      {outlined === today ? null : (
        <>
          <DayOfQuilt day={outlined} />
          <Words kind="item" style={styles.onDay}>
            {wasSolved ? "Solved." : "Not solved."}
          </Words>
        </>
      )}
    </>
  );
  return isNew ? (
    <Entering look={comesAfter} pace={paces.told}>
      {said}
    </Entering>
  ) : (
    <View>{said}</View>
  );
}

const useStyles = stylesFrom(({ beside, edges, grow, spacing }) => ({
  played: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: edges.bottom,
  },
  twist: {
    height: grow(puzzleBoard.twist),
    marginBottom: grow(puzzleBoard.underTwist),
    alignItems: "center",
  },
  under: { height: grow(puzzleBoard.under), justifyContent: "flex-end" },
  takesBack: { flexDirection: "row", gap: grow(4) },
  atRest: { width: "100%" },
  beside: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: grow(puzzleColumns.between),
    maxWidth: grow(puzzleColumns.widest),
    paddingHorizontal: beside.aroundWords,
  },
  said: { width: grow(puzzleColumns.said) },
  day: { paddingTop: spacing.close, paddingHorizontal: spacing.page },
  solved: { alignItems: "center", paddingTop: spacing.beside },
  first: { flex: 1, alignItems: "flex-start", paddingTop: 0 },
  board: { alignSelf: "center" },
  result: { gap: grow(2), paddingTop: spacing.heading, paddingHorizontal: spacing.page },
  onDay: { paddingHorizontal: spacing.page, paddingBottom: spacing.heading },
}));
