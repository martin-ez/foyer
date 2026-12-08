import { StyleSheet, Text, View } from "react-native";
import {
  boxShadow,
  cards,
  colours,
  depth,
  lines,
  pile,
  radii,
  sheetEdges,
  textStyle,
} from "../design/tokens";

const { notebook } = pile;

/** A notebook waiting in the corner of its view on a phone, `width` wide: a space's cover in its
 *  `cover` colour, held shut by its band and labelled, or the Inbox's pad when `cover` is null,
 *  saying Notebook over `line`. Screen readers skip it: what holds it names it. */
export function NotebookCard({
  cover,
  line,
  width,
}: {
  cover: string | null;
  line: string;
  width: number;
}) {
  const words = (
    <>
      <Text numberOfLines={1} style={styles.name}>
        Notebook
      </Text>
      <Text numberOfLines={1} style={styles.line}>
        {line}
      </Text>
    </>
  );
  if (cover === null) {
    return (
      <View aria-hidden style={[styles.pad, { width }]}>
        <View style={styles.binding} />
        {Array.from({ length: padLines }, (_, ruled) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a pad's lines never move.
          <View key={ruled} style={styles.ruled} />
        ))}
        <View style={styles.padWords}>{words}</View>
      </View>
    );
  }
  return (
    <View aria-hidden style={[styles.cover, { width, backgroundColor: cover }]}>
      <View style={styles.band} />
      <View style={styles.label}>{words}</View>
    </View>
  );
}

const padLines = Math.floor((pile.card.height - notebook.pad.binding) / notebook.pad.line);

const under = [...sheetEdges(notebook.sheets, { x: 1, y: 1 }), ...pile.shadow];

const styles = StyleSheet.create({
  cover: {
    height: pile.card.height,
    borderTopLeftRadius: radii.paper,
    borderBottomLeftRadius: radii.paper,
    borderTopRightRadius: radii.cover,
    borderBottomRightRadius: radii.cover,
    boxShadow: boxShadow([
      { x: notebook.spine, y: 0, blur: 0, colour: cards.space.spineShadow, inset: true },
      ...under,
    ]),
  },
  band: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: notebook.band.right,
    width: notebook.band.width,
    backgroundColor: colours.black,
    opacity: notebook.band.opacity,
  },
  label: {
    position: "absolute",
    left: notebook.label.left,
    top: notebook.label.top,
    width: notebook.label.width,
    paddingVertical: notebook.label.down,
    paddingHorizontal: notebook.label.across,
    gap: notebook.label.gap,
    borderRadius: radii.sticker,
    backgroundColor: colours.page,
    boxShadow: boxShadow(depth.stuck),
  },
  pad: {
    height: pile.card.height,
    borderRadius: radii.paper,
    backgroundColor: colours.sticker,
    boxShadow: boxShadow(under),
  },
  binding: {
    height: notebook.pad.binding,
    backgroundColor: colours.binding,
    borderTopLeftRadius: radii.paper,
    borderTopRightRadius: radii.paper,
  },
  ruled: {
    height: notebook.pad.line,
    borderBottomWidth: lines.hairline,
    borderBottomColor: colours.guide,
  },
  padWords: {
    position: "absolute",
    left: notebook.pad.words.left,
    top: notebook.pad.words.top,
    right: notebook.pad.words.right,
    gap: notebook.label.gap,
  },
  name: textStyle(pile.text.name),
  line: textStyle(pile.text.line),
});
