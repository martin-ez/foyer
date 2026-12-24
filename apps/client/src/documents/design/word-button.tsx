import { Text } from "react-native";
import { useDesign } from "./design";
import type { Tone } from "./words";

/** Underlined words in the middle of a sentence that change what they say, in the letters of the
 *  words around them. They run on to the next line as those do. */
export function WordButton({
  words,
  tone = "label",
  onPress,
}: {
  words: string;
  tone?: Tone;
  onPress: () => void;
}) {
  const { colours } = useDesign();
  return (
    <Text
      role="button"
      suppressHighlighting
      onPress={onPress}
      style={{
        color: colours[tone],
        textDecorationLine: "underline",
        textDecorationColor: colours.underline,
      }}
    >
      {words}
    </Text>
  );
}
