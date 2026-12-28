import { Pressable, View, type ViewProps } from "react-native";
import { stylesFrom } from "../design/design";
import { GameMark } from "../design/game-mark";
import { HabitRowPaint } from "../design/habit-paint";
import { Picture } from "../design/picture";
import { gameRow } from "../design/tokens";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { useGoesOnAside } from "../habits/goes-on-aside";
import { showQuiltDay } from "../habits/quilt-at";
import { useClock } from "../household/clock";
import { useHousehold, useRead, useView } from "../household/household-context";
import { useRowParts } from "../writing/row-pieces";
import type { Game } from "./game";
import { isLeft } from "./halfway";
import { howFar, isAmong, rowWords, solvedOn } from "./on-day";
import { halfway } from "./on-this-device";
import { puzzlePageId } from "./puzzle-at";

/** Some games of a member's daily puzzle `id`, with how far they are with each on a day. All of a
 *  game's row opens it, unless the day is over. */
export function GameRows({ id, games, day }: { id: string; games: readonly Game[]; day: string }) {
  return (
    <View role={"list" as ViewProps["role"]}>
      {games.map((game) => (
        <GameRow key={game.id} id={id} game={game} day={day} />
      ))}
    </View>
  );
}

const { paint } = gameRow;
const solvedPaint = { ...paint, reachesFurther: false };

function GameRow({ id, game, day }: { id: string; game: Game; day: string }) {
  const { today } = useClock();
  const household = useHousehold();
  const { memberId } = household;
  const { places, prepare } = useFrame();
  const styles = useStyles();
  const parts = useRowParts(game.id);
  const fades = useGoesOnAside();
  const isSolved = useView((view) => isAmong(solvedOn(view, id, day), game.id));
  const isStarted = useRead(halfway.boards, (boards) => isLeft(boards, game.id, { memberId, day }));
  const isOver = day !== today;
  const far = howFar({ isSolved, isOver, isLeft: isStarted });
  return (
    <View ref={parts.row} role={"listitem" as ViewProps["role"]}>
      <HabitRowPaint
        id={game.id}
        hue={game.hue}
        count={isSolved ? solvedPaint : null}
        still
        fades={fades}
      />
      <Pressable
        ref={parts.opens}
        role="button"
        disabled={isOver}
        onPressIn={() => prepare(game.id, "row", puzzlePageId)}
        onPress={() => {
          showQuiltDay();
          places.open(game.id, "row", undefined, puzzlePageId);
        }}
        style={styles.row}
      >
        <GameMark
          picture={<game.Picture />}
          solvedBy={isSolved ? household.penOf(memberId) : null}
        />
        <View style={styles.words}>
          <Words ref={parts.name} kind="gameName">
            {game.name}
          </Words>
          <Words kind={isSolved ? "gameSolved" : "underRow"}>{rowWords(game, far)}</Words>
        </View>
        {isOver ? null : <Picture icon="open" size={20} line="icon" tone="strong" />}
      </Pressable>
    </View>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.heading,
    minHeight: grow(gameRow.height),
    paddingHorizontal: spacing.page,
  },
  words: { flex: 1, minWidth: 0 },
}));
