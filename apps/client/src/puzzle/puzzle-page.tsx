import { puzzleColour, puzzleName } from "@foyer/shared";
import { View } from "react-native";
import { stylesFrom } from "../design/design";
import type { Mark } from "../design/mark";
import { ItemDab } from "../design/paint";
import { Words } from "../design/words";
import { ItemTitle, Page } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { DayOfQuilt } from "../habits/day-of-quilt";
import { KeptUp } from "../habits/kept-up";
import { quiltDay } from "../habits/quilt-at";
import { Quilt } from "../habits/quilt-view";
import { useClock } from "../household/clock";
import { longDayWords } from "../household/date-words";
import { useView } from "../household/household-context";
import { GameRows } from "./game-rows";
import { games } from "./games";
import { solvedOn } from "./on-day";

/** The mark of the daily puzzle, in front of its title. */
export const puzzleMark: Mark = { kind: "icon", icon: "puzzle" };

/** The page of the daily puzzle, where someone picks one of its games. Each says how far they are
 *  with it, today or on the day they outline in the quilt. */
export function PuzzlePage() {
  const id = useView((view) => view.puzzle?.id ?? null);
  return id === null ? null : <PageOfPuzzle id={id} />;
}

function PageOfPuzzle({ id }: { id: string }) {
  const { today } = useClock();
  const styles = useStyles();
  const day = useStore(quiltDay) ?? today;
  const isSolved = useView((view) => solvedOn(view, id, today) !== null);
  return (
    <Page
      name={puzzleName}
      paint={null}
      behind={<ItemDab seed={id} hue={puzzleColour} done={isSolved} />}
    >
      <ItemTitle name={puzzleName} hue={puzzleColour} mark={puzzleMark} />
      {day === today ? (
        <View style={styles.today}>
          <Words kind="facts">{longDayWords(today)}</Words>
        </View>
      ) : (
        <DayOfQuilt day={day} />
      )}
      <GameRows id={id} games={games} day={day} />
      <KeptUp id={id} hue={puzzleColour} />
      <Quilt label="The daily puzzle in the quilt" only={id} />
    </Page>
  );
}

const useStyles = stylesFrom(({ sizes, spacing }) => ({
  today: {
    minHeight: sizes.touch,
    paddingTop: spacing.close,
    paddingHorizontal: spacing.page,
  },
}));
