import { View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Drawing, Path } from "../design/drawing";

/** The circle that a red pen drew around the number of today, which it lies over, `top` points from
 *  its top. */
export function TodayCircle({ top = -4 }: { top?: number }) {
  const { colours, grow, lines } = useDesign();
  const styles = useStyles();
  return (
    <View style={[styles.circle, { top: grow(top) }]}>
      <Drawing width={grow(40)} height={grow(36)} box={[40, 36]}>
        <Path
          d="M31 6 C22 1.5 7 4 4.5 15 C2.5 26 13 33.5 23 32 C34 30.5 38.5 20 34 11.5 C31.5 6.5 25 3.8 18 5"
          stroke={colours.red}
          strokeWidth={lines.mark}
        />
      </Drawing>
    </View>
  );
}

const useStyles = stylesFrom(({ grow }) => ({
  circle: { position: "absolute", left: "50%", marginLeft: grow(-20), pointerEvents: "none" },
}));
