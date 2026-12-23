import { Pressable, View } from "react-native";
import { stylesFrom } from "./design";
import { movesAreInstant } from "./reduced-motion";
import { paces } from "./tokens";
import { turnsWithSpace } from "./views";
import { Words } from "./words";

/** Something that's on or off, by its name, with a switch at the end of the row. One that `leads`
 *  is as large as a heading, for what's under it. */
export function Switch({
  name,
  on,
  leads = false,
  onChange,
}: {
  name: string;
  on: boolean;
  leads?: boolean;
  onChange: (on: boolean) => void;
}) {
  const styles = useStyles();
  const turn = () => onChange(!on);
  return (
    <Pressable
      role="switch"
      aria-label={name}
      aria-checked={on}
      onPress={turn}
      {...turnsWithSpace(turn)}
      style={leads ? styles.leading : styles.row}
    >
      <Words kind={leads ? "heading" : "item"} style={styles.name}>
        {name}
      </Words>
      <View style={[styles.track, on && styles.on]}>
        <View style={[styles.knob, movesAreInstant() && styles.atOnce, on && styles.knobOn]} />
      </View>
    </Pressable>
  );
}

const useStyles = stylesFrom(({ colours, lines, sizes, spacing }) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.mark,
    minHeight: sizes.touch + 2,
    paddingHorizontal: spacing.page,
  },
  leading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.mark,
    paddingTop: spacing.page + spacing.close,
    paddingBottom: spacing.close,
    paddingHorizontal: spacing.page,
  },
  name: { flex: 1, minWidth: 0 },
  track: {
    width: sizes.switchWidth,
    height: sizes.switchHeight,
    padding: sizes.switchInset,
    borderRadius: sizes.switchHeight / 2,
    borderWidth: lines.switch,
    borderColor: colours.faint,
  },
  on: { borderColor: colours.ink, backgroundColor: colours.ink },
  knob: {
    width: sizes.switchKnob,
    height: sizes.switchKnob,
    borderRadius: sizes.switchKnob / 2,
    backgroundColor: colours.faint,
    transitionProperty: "transform",
    transitionDuration: `${paces.switch.duration}ms`,
  } as object,
  atOnce: { transitionDuration: "0ms" } as object,
  knobOn: {
    backgroundColor: colours.onInk,
    transform: [
      {
        translateX: sizes.switchWidth - sizes.switchKnob - 2 * (sizes.switchInset + lines.switch),
      },
    ],
  },
}));
