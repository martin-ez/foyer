import { Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { useSaidAsItChanges } from "../frame/said-as-it-changes";
import { useClock } from "../household/clock";
import { longDayWords } from "../household/date-words";
import { showQuiltDay } from "./quilt-at";

/** Which day of the quilt is outlined, over what was done on it, with the way back to today. */
export function DayOfQuilt({ day }: { day: string }) {
  const { today } = useClock();
  const styles = useStyles();
  const words = day === today ? "Today" : longDayWords(day);
  const said = useSaidAsItChanges(words);
  return (
    <View style={styles.day}>
      <View {...said}>
        <Words kind="smallHeading" role="heading" aria-level={2}>
          {words}
        </Words>
      </View>
      {day === today ? null : (
        <Pressable role="button" onPress={() => showQuiltDay()} style={styles.back}>
          <Words kind="fieldLabel">Back to today</Words>
        </Pressable>
      )}
    </View>
  );
}

const useStyles = stylesFrom(({ sizes, spacing }) => ({
  day: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    alignContent: "center",
    justifyContent: "space-between",
    columnGap: spacing.mark,
    minHeight: sizes.touch,
    paddingHorizontal: spacing.page,
  },
  back: { minHeight: sizes.touch, justifyContent: "center" },
}));
