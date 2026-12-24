import { type StyleProp, View, type ViewStyle } from "react-native";
import { grain } from "./grain";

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
  const cut = {
    width: size,
    height: size,
    backgroundColor: colour,
    clipPath: `path("${outline}")`,
  };
  return <View style={[style, grain, cut as ViewStyle]} />;
}
