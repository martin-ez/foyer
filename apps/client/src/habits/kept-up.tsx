import { View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import { HabitCountPaint } from "../design/habit-paint";
import { RollingNumber } from "../design/rolling-number";
import { Words } from "../design/words";
import { useSaidAsItChanges } from "../frame/said-as-it-changes";
import { useClock } from "../household/clock";
import { useView } from "../household/household-context";
import { countSaid, paintedCountOf } from "./habit-facts";

/** How many days or weeks in a row a habit was done, over its paint once it is today, and since when
 *  and how often in all. */
export function KeptUp({ id, hue }: { id: string; hue: Hue }) {
  const { today } = useClock();
  const styles = useStyles();
  const kept = useView((view) => countSaid(view, id, today));
  const painted = useView((view) => paintedCountOf(view, id, today));
  const words = kept ? [`${kept.number} ${kept.says}`, ...kept.more].join(". ") : "";
  const said = useSaidAsItChanges(words);
  return (
    <View {...said} style={kept ? styles.kept : styles.noneKept}>
      <HabitCountPaint id={id} hue={hue} reach={kept && painted ? painted.reach : null} />
      {kept ? (
        <>
          <RollingNumber number={kept.number} kind="habitCountLarge" />
          <View style={styles.keptSays}>
            <Words kind="habitUnitLarge">{kept.says}</Words>
            {kept.more.map((line) => (
              <Words key={line} kind="habitTotal">
                {line}
              </Words>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  kept: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    alignContent: "center",
    columnGap: spacing.heading,
    minHeight: sizes.habitCount,
    marginTop: grow(4),
    marginBottom: spacing.beside,
    paddingHorizontal: spacing.page,
  },
  keptSays: { flexShrink: 1 },
  noneKept: { height: spacing.beside },
}));
