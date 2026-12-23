import { type StyleProp, View, type ViewStyle } from "react-native";
import { Drawing, Path } from "./drawing";

/** A small piece of paper, `size` points wide and tall, cut along an `outline`. */
export function CutPaper({
  size,
  outline,
  colour,
  style,
}: {
  size: number;
  outline: string;
  colour: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[style, { width: size, height: size }]}>
      <Drawing width={size} height={size} box={[size, size]}>
        <Path d={outline} fill={colour} />
      </Drawing>
    </View>
  );
}
