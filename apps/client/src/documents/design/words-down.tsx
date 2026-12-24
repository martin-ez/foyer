import { useState } from "react";
import { View } from "react-native";
import { useDesign } from "./design";
import type { TextKind } from "./tokens";
import { Words } from "./words";

/** Words written down the page instead of across it, on one line that takes the height left. */
export function WordsDown({ kind, words }: { kind: TextKind; words: string }) {
  const { text } = useDesign();
  const [height, setHeight] = useState(0);
  const across = Number(text[kind].lineHeight);
  return (
    <View
      onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
      style={{ flex: 1, minHeight: 0, width: across }}
    >
      <Words
        kind={kind}
        numberOfLines={1}
        style={{
          position: "absolute",
          top: 0,
          left: across,
          width: height,
          transformOrigin: "0 0",
          transform: [{ rotate: "90deg" }],
        }}
      >
        {words}
      </Words>
    </View>
  );
}
