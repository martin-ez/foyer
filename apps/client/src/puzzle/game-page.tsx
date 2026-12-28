import { explainOnce, puzzleColour, puzzleName, type SolvedGame } from "@foyer/shared";
import { type RefObject, use, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type HostInstance, View } from "react-native";
import { PictureButton } from "../design/button";
import { stylesFrom } from "../design/design";
import { Entering } from "../design/entering";
import { focusOn, hasFocusIn } from "../design/focus";
import { moveOnce } from "../design/motion";
import { type MovedLook, track } from "../design/moved-look";
import { elementOf } from "../design/moved-view";
import { ItemDab } from "../design/paint";
import { Picture } from "../design/picture";
import { movesAreInstant } from "../design/reduced-motion";
import { keepStill } from "../design/still-screen";
import { type Pace, paces, puzzleBoard, puzzleColumns } from "../design/tokens";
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
import { useHousehold, useView } from "../household/household-context";
import { useBoardRoom } from "./board-room";
import type { Game, Play } from "./game";
import { GameRows } from "./game-rows";
import { games } from "./games";
import { Instructions } from "./instructions";
import { isAmong, solvedOn } from "./on-day";
import { puzzleMark } from "./puzzle-page";
import { usePlayOf, usePuzzleOf } from "./use-play";

/** The page of a game of the daily puzzle: how to play it, the first time, then only its board, and
 *  once it's solved also how it went, the days in a row and the other games, or the quilt when it's
 *  the only game there is. */
export function GamePage({ game }: { game: Game }) {
  const id = useView((view) => view.puzzle?.id ?? null);
  return id === null ? null : <PageOfGame id={id} game={game} />;
}

type Shows = "explained" | "help" | "play" | "solved";

const nothing: readonly string[] = [];

function PageOfGame({ id, game }: { id: string; game: Game }) {
  const { today } = useClock();
  const [day, setDay] = useState(today);
  const twist = game.twistOn(day);
  const explaining = useExplaining(id, game, day);
  const box = useRef<HostInstance>(null);
  const stays = useRef<HostInstance>(null);
  const glide = useGlideToPlace(box, stays);
  const puzzle = usePuzzleOf(game, day);
  const { play, solved, isNew } = usePlayOf(id, {
    game,
    day,
    puzzle,
    isPlayed: explaining.explained === null,
    beforeEnd: glide.from,
  });
  const isSolved = solved !== null;
  const shows: Shows = explaining.isAsked
    ? "help"
    : isSolved
      ? "solved"
      : explaining.explained
        ? "explained"
        : "play";
  const isPlayed = shows === "play";
  const { isWide, ...rooms } = useBoardRoom();
  const styles = useStyles();
  useLayoutEffect(() => glide.to(shows === "solved"), [glide, shows]);
  useOnNewDay(today, () => {
    if (isSolved) setDay(today);
  });

  const { name, hue, mark, seed } = titleOf(id, game);
  const isBeside = isWide && !isPlayed;
  const room = isPlayed ? rooms.played : rooms.solved;
  const says = solved ? (
    <SaysSolved id={id} game={game} day={day} solved={solved} isNew={isNew} />
  ) : null;
  return (
    <Page
      name={name}
      paint={null}
      isWhole
      isStill={isPlayed}
      behind={isPlayed ? null : <ItemDab seed={seed} hue={hue} done={isSolved} />}
      end={
        <PictureButton
          label="How to play"
          aria-expanded={shows === "help"}
          onPress={() => {
            if (shows === "explained") explaining.start();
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
            <TitleAsPlayed name={name} twist={twist} />
          ) : (
            <>
              <ItemTitle name={name} hue={hue} mark={mark} />
              <Words kind="facts" style={styles.day}>
                {longDayWords(day)}
                {twist && shows !== "explained" ? ` · ${twist}` : ""}
              </Words>
              {isBeside && shows === "solved" ? says : null}
            </>
          )}
        </View>
        {explaining.explained && (shows === "help" || shows === "explained") ? (
          <Instructions
            key="instructions"
            explained={explaining.explained}
            isWide={isBeside}
            goesOn={shows === "help" ? "Back to the puzzle" : "Start"}
            onGoOn={shows === "help" ? explaining.leave : explaining.start}
          />
        ) : (
          <View key="board" style={isPlayed ? null : [styles.solved, isBeside && styles.first]}>
            {play ? (
              <View style={[styles.board, fromCorner]} ref={box}>
                <game.Board
                  name={name}
                  play={play}
                  isPlayed={isPlayed}
                  solved={solved}
                  room={room}
                  takesFocus={explaining.wasLeft}
                  stays={stays}
                />
              </View>
            ) : (
              <game.EmptyBoard day={day} room={room} />
            )}
          </View>
        )}
        {isPlayed ? (
          <View key="under" style={styles.under}>
            {play && !play.isOver ? <TakesBack play={play} /> : null}
          </View>
        ) : shows === "solved" && !isBeside ? (
          <View key="says">{says}</View>
        ) : null}
      </View>
    </Page>
  );
}

function titleOf(id: string, { name, hue, icon, id: seed }: Game) {
  return games.length === 1
    ? { name: puzzleName, hue: puzzleColour, mark: puzzleMark, seed: id }
    : { name, hue, mark: { kind: "game", icon } as const, seed };
}

function useExplaining(id: string, game: Game, day: string) {
  const household = useHousehold();
  const [isAsked, setAsked] = useState(false);
  const [wasLeft, setLeft] = useState(false);
  const known = useView((view) => view.item(id)?.habit?.puzzle?.explained ?? nothing);
  const leave = () => {
    setLeft(true);
    setAsked(false);
  };
  useOpenThing("layer", isAsked, leave);
  const all = useMemo(() => game.explains(day), [game, day]);
  const wanted = all.filter(({ name }) => !known.includes(name));
  const [first] = isAsked ? all : wanted;
  return {
    /** What it explains now, or null when there's nothing left to. */
    explained: first?.says ?? null,
    isAsked,
    wasLeft,
    ask: () => setAsked(true),
    leave,
    start: () => {
      setLeft(true);
      household.make(...wanted.map(({ name }) => explainOnce(id, name)));
    },
  };
}

function useGlideToPlace(
  box: RefObject<HostInstance | null>,
  stays: RefObject<HostInstance | null>,
) {
  const parts = use(PagePartsContext);
  const before = useRef<{ lay: DOMRect; hadFocus: boolean } | null>(null);
  return useMemo(
    () => ({
      from: () => {
        if (!box.current) return;
        const element = elementOf(box.current);
        const kept = elementOf(stays.current ?? box.current);
        before.current = { lay: kept.getBoundingClientRect(), hadFocus: hasFocusIn(element) };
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
    [box, stays, parts],
  );
}

function useOnNewDay(today: string, changed: () => void) {
  const latest = useRef(changed);
  latest.current = changed;
  const before = useRef(today);
  useEffect(() => {
    if (before.current === today) return;
    before.current = today;
    latest.current();
  }, [today]);
}

function TitleAsPlayed({ name, twist }: { name: string; twist: string | null }) {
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
        <Words kind="facts">{name}</Words>
      </View>
      {twist ? <Words kind="facts">{twist}</Words> : null}
    </View>
  );
}

const comes: MovedLook = { opacity: track(0, 1) };

function TakesBack({ play }: { play: Play }) {
  const styles = useStyles();
  if (!useStore(play.hasBegun)) return null;
  return (
    <Entering look={comes} pace={paces.fade} style={styles.takesBack}>
      <PictureButton label="Undo" onPress={() => play.undo()}>
        <Picture icon="undo" size={22} line="itemIcon" tone="strong" />
      </PictureButton>
      <PictureButton label="Start over" onPress={() => play.startOver()}>
        <Picture icon="startOver" size={22} line="itemIcon" tone="strong" />
      </PictureButton>
    </Entering>
  );
}

function SaysSolved({
  id,
  game,
  day,
  solved,
  isNew,
}: {
  id: string;
  game: Game;
  day: string;
  solved: SolvedGame;
  isNew: boolean;
}) {
  const isBoardInPlace = useIsMoveOver(isNew && !movesAreInstant() ? paces.glide : null);
  const { today } = useClock();
  const styles = useStyles();
  if (!isBoardInPlace) return null;
  const others = games.filter((each) => each !== game);
  const said = (
    <>
      <View style={styles.result}>
        <Words kind="heading">{game.solvedWords(solved)}</Words>
        <Words kind="facts">
          {day === today ? "There’s a new one tomorrow." : "There’s a new one today."}
        </Words>
      </View>
      <KeptUp id={id} hue={puzzleColour} />
      {others.length > 0 ? <AlsoToday id={id} others={others} /> : <DaysSolved id={id} />}
    </>
  );
  return isNew ? (
    <Entering look={comes} pace={paces.told}>
      {said}
    </Entering>
  ) : (
    <View>{said}</View>
  );
}

function AlsoToday({ id, others }: { id: string; others: readonly Game[] }) {
  const { today } = useClock();
  const styles = useStyles();
  const areSolved = useView((view) => {
    const solved = solvedOn(view, id, today);
    return others.every((game) => isAmong(solved, game.id));
  });
  return (
    <>
      <Words kind="part" role="heading" aria-level={2} style={styles.also}>
        {areSolved ? "Also solved today" : "Also today"}
      </Words>
      <GameRows id={id} games={others} day={today} />
    </>
  );
}

function DaysSolved({ id }: { id: string }) {
  const { today } = useClock();
  const styles = useStyles();
  const outlined = useStore(quiltDay) ?? today;
  const wasSolved = useView((view) => solvedOn(view, id, outlined) !== null);
  return (
    <>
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
}

function useIsMoveOver(pace: Pace | null): boolean {
  const [isOver, setOver] = useState(pace === null);
  useEffect(() => {
    if (isOver || !pace) return;
    const timer = setTimeout(() => setOver(true), pace.duration);
    return () => clearTimeout(timer);
  }, [isOver, pace]);
  return isOver;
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
  also: { paddingTop: spacing.heading, paddingBottom: grow(4), paddingHorizontal: spacing.page },
  onDay: { paddingHorizontal: spacing.page, paddingBottom: spacing.heading },
}));
