import { comingUp } from "@foyer/shared";
import { View } from "react-native";
import { stylesFrom } from "../design/design";
import { MoreInside } from "../design/marks";
import { Words } from "../design/words";
import { ItemRow } from "../frame/item-row";
import { useClock } from "../household/clock";
import { useView } from "../household/household-context";
import { comingFacts } from "../household/item-facts";
import { useMinuteOfDay } from "../household/minute-of-day";
import { useEditor } from "../writing/editor-context";

/** What's next in a space within a week, above the lines of its page, where it has its own place
 *  too. */
export function ComingUp({ spaceId }: { spaceId: string }) {
  const clock = useClock();
  const minute = useMinuteOfDay();
  const editor = useEditor();
  const styles = useStyles();
  const next = useView((view) => {
    const date = comingUp(view, { ...clock, minute }, spaceId);
    return date && comingFacts(view, date, clock);
  });
  if (!next) return null;
  const { id, place, name, hue, mark, details, inside, task, occurrence } = next;
  return (
    <View style={styles.coming}>
      <View style={styles.header}>
        <Words kind="fieldName" role="heading" aria-level={2}>
          Coming up
        </Words>
      </View>
      <ItemRow
        key={place}
        id={id}
        place={place}
        isShownAgain
        name={name}
        hue={hue}
        mark={mark}
        details={details}
        aside={inside === "nothing" ? null : <MoreInside />}
        {...(task ? { onTick: () => editor.tick(id, occurrence, true) } : {})}
      />
    </View>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  coming: { paddingBottom: spacing.beside },
  header: {
    height: grow(28),
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.page,
  },
}));
