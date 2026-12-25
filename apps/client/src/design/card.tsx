import type { ReactNode, Ref } from "react";
import {
  type HostInstance,
  type StyleProp,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { stylesFrom, useDesign } from "./design";
import { Grain, grain } from "./grain";

/** A piece of paper that lies over the page, with a line around it and a soft shadow under it. */
export function Card({
  style,
  children,
  ...rest
}: Omit<ViewProps, "style"> & {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  ref?: Ref<HostInstance>;
}) {
  const { radii } = useDesign();
  const styles = useStyles();
  return (
    <View {...rest} style={[styles.card, grain, style]}>
      <Grain corners={{ borderRadius: radii.card }} />
      {children}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, radii }) => ({
  card: {
    borderWidth: lines.hair,
    borderColor: colours.edge,
    borderRadius: radii.card,
    backgroundColor: colours.paper,
    boxShadow: `0 ${grow(6)}px ${grow(20)}px ${grow(-6)}px ${colours.shadow}, 0 1px 3px ${colours.closeShadow}`,
  },
}));
