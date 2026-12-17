import type { ReactNode } from "react";
import { StyleSheet, Text, type TextStyle, View } from "react-native";
import { useTextLines } from "./text-lines";

/** What follows words on their last line, such as a heading's fold or a task's open button, laid
 *  over the words `text`, set as `look` and as wide as what holds this, which lays them out the
 *  same way unseen to find where their last line ends. */
export function BesideWords({
  text,
  look,
  children,
}: {
  text: string;
  look: TextStyle;
  children: ReactNode;
}) {
  const { lines, props } = useTextLines(true, text);
  const last = lines.at(-1);
  return (
    <View style={styles.beside}>
      <Text {...props} aria-hidden style={[look, styles.unseen]}>
        {text}
      </Text>
      {last ? (
        <View
          style={[
            styles.besideWords,
            { left: last.x + last.width, top: last.y, height: last.height },
          ]}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  beside: { position: "absolute", left: 0, top: 0, right: 0, pointerEvents: "box-none" },
  unseen: { opacity: 0, pointerEvents: "none" },
  besideWords: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    pointerEvents: "box-none",
  },
});
