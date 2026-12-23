import { View } from "react-native";
import type { Pen } from "./colours";
import { stylesFrom, useDesign } from "./design";
import { Words } from "./words";

/** Someone in the household, as the first letter of their name on the colour of their pen. It says
 *  nothing to screen readers, so their name is always beside it. */
export function PersonMark({ name, pen }: { name: string; pen: Pen }) {
  const { colours } = useDesign();
  const styles = useStyles();
  const [initial = ""] = name.trim();
  return (
    <View aria-hidden style={[styles.mark, { backgroundColor: colours.pens[pen] }]}>
      <Words kind="initial">{initial.toLocaleUpperCase()}</Words>
    </View>
  );
}

const useStyles = stylesFrom(({ sizes }) => ({
  mark: {
    width: sizes.person,
    height: sizes.person,
    borderRadius: sizes.person / 2,
    alignItems: "center",
    justifyContent: "center",
  },
}));
