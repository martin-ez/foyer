import { View } from "react-native";
import { useDesign } from "./design";
import { lines, type TextKind } from "./tokens";

/** The caret of someone else who's writing, in the colour of their pen, among words of a kind. It
 *  takes no room. */
export function CaretOfOther({ colour, kind }: { colour: string; kind: TextKind }) {
  const { text } = useDesign();
  const height = Number(text[kind].fontSize);
  return (
    <View accessible={false} style={{ width: 0, height }}>
      <View style={{ position: "absolute", width: lines.caret, height, backgroundColor: colour }} />
    </View>
  );
}
