import { View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { useMinuteOfDay } from "../household/minute-of-day";

/** The line across the hours of today that says when it is now. */
export function NowLine({ firstHour }: { firstHour: number }) {
  const { sizes } = useDesign();
  const styles = useStyles();
  const minute = useMinuteOfDay();
  if (minute < firstHour * 60) return null;
  return (
    <View aria-hidden style={[styles.now, { top: (minute / 60 - firstHour) * sizes.hour - 1 }]}>
      <View style={styles.dot} />
    </View>
  );
}

const useStyles = stylesFrom(({ colours, lines, sizes }) => ({
  now: {
    position: "absolute",
    left: -sizes.nowDot / 2,
    right: 0,
    zIndex: 1,
    height: lines.now,
    borderRadius: lines.now / 2,
    backgroundColor: colours.red,
    pointerEvents: "none",
  },
  dot: {
    position: "absolute",
    left: 0,
    top: (lines.now - sizes.nowDot) / 2,
    width: sizes.nowDot,
    height: sizes.nowDot,
    borderRadius: sizes.nowDot / 2,
    backgroundColor: colours.red,
  },
}));
