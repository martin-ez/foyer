import { useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Entering } from "../design/entering";
import { grain } from "../design/grain";
import { track } from "../design/moved-look";
import { Picture } from "../design/picture";
import { paces } from "../design/tokens";
import { Words } from "../design/words";
import { useFrame } from "./frame-context";
import { useOpenThing } from "./open-things";

const shown = { opacity: track(0, 1) };

/** Search, over the whole page: what was opened lately, and then what has the words someone types.
 *  What's found opens on the page where it lives. */
export function Search({ onClose }: { onClose: () => void }) {
  const { library, places } = useFrame();
  const { colours, text } = useDesign();
  const styles = useStyles();
  const [words, setWords] = useState("");
  const lately = useRef(library.opened()).current;
  useOpenThing("layer", true, onClose);
  const asked = words.trim();
  const found = asked ? library.search(asked) : lately;
  return (
    <Entering look={shown} pace={paces.small} style={StyleSheet.absoluteFill}>
      <View role="dialog" aria-label="Search" style={[styles.search, grain]}>
        <View style={styles.top}>
          <View style={styles.field}>
            <Picture icon="search" size={20} tone="label" />
            <TextInput
              autoFocus
              aria-label="Search"
              placeholder="Search everything"
              placeholderTextColor={colours.label}
              value={words}
              onChangeText={setWords}
              style={[text.menuRow, styles.input]}
            />
          </View>
          <Pressable role="button" onPress={onClose} style={styles.close}>
            <Words kind="button">Close</Words>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.found} keyboardShouldPersistTaps="handled">
          {asked ? null : (
            <Words kind="detail" style={styles.lately}>
              Opened lately
            </Words>
          )}
          {found.map((id) => (
            <library.Found
              key={id}
              id={id}
              onOpen={() => {
                const way = library.wayTo(id);
                if (way) places.goTo(way);
              }}
            />
          ))}
          {asked && found.length === 0 ? (
            <Words kind="text" tone="label" style={styles.nothing}>
              Nothing has those words.
            </Words>
          ) : null}
        </ScrollView>
      </View>
    </Entering>
  );
}

const useStyles = stylesFrom(({ colours, edges, lines, radii, sizes, spacing }) => ({
  search: { ...StyleSheet.absoluteFill, backgroundColor: colours.paper },
  top: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: edges.top + spacing.close,
    paddingBottom: spacing.close,
    paddingLeft: spacing.edge,
    borderBottomWidth: lines.hair,
    borderBottomColor: colours.rule,
  },
  field: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.beside,
    height: sizes.touch,
    paddingHorizontal: spacing.edge,
    borderWidth: lines.hair,
    borderColor: colours.edge,
    borderRadius: radii.button,
    backgroundColor: colours.card,
  },
  input: { flex: 1, minWidth: 0, height: "100%", outlineWidth: 0 },
  close: { height: sizes.touch, justifyContent: "center", paddingHorizontal: spacing.edge },
  found: { paddingVertical: spacing.close, paddingBottom: edges.bottom },
  lately: { paddingHorizontal: spacing.page, paddingVertical: spacing.close },
  nothing: { paddingHorizontal: spacing.page, paddingVertical: spacing.mark },
}));
