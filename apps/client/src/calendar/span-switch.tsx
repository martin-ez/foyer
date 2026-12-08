import { Pressable, StyleSheet, View } from "react-native";
import { Picture } from "../design/pictures";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import type { CalendarSpan } from "./calendar-view";

const choices: { span: CalendarSpan; name: string }[] = [
  { span: "day", name: "Day" },
  { span: "week", name: "Week" },
  { span: "month", name: "Month" },
];

/** The Calendar's switch on a wide screen between a day, a week and a month, each drawn as a
 *  picture and named for screen readers, with the one shown filled. */
export function SpanSwitch({
  span,
  onPick,
}: {
  span: CalendarSpan;
  onPick: (span: CalendarSpan) => void;
}) {
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Show a day, a week or a month"
      style={styles.switch}
    >
      {choices.map((choice) => {
        const picked = choice.span === span;
        return (
          <Pressable
            key={choice.span}
            accessibilityRole="radio"
            accessibilityLabel={choice.name}
            aria-checked={picked}
            hitSlop={{ top: reach, bottom: reach }}
            onPress={() => onPick(choice.span)}
            style={[styles.choice, picked ? styles.picked : null]}
          >
            <Picture
              picture={choice.span}
              size={sizes.icon.small}
              colour={picked ? colours.sticker : colours.strong}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const reach = (sizes.touchTarget - sizes.switch.height) / 2;

const styles = StyleSheet.create({
  switch: {
    flexDirection: "row",
    padding: sizes.switch.inset - lines.stroke,
    borderWidth: lines.stroke,
    borderColor: colours.outline,
    borderRadius: radii.round,
    marginLeft: spacing.extraSmall,
  },
  choice: {
    width: sizes.switch.choice,
    height: sizes.switch.height,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.round,
  },
  picked: { backgroundColor: colours.strong },
});
