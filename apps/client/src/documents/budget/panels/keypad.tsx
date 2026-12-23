import { useEffect, useRef } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom } from "../../design/design";
import { Picture } from "../../design/picture";
import { keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { wholePage } from "../../frame/whole-page";
import { useEditor } from "../../writing/editor-context";
import { type Key, keyOf, keys } from "../keypad";

const names: Partial<Record<Key, string>> = { ".": "Point", erase: "Delete" };

/** The keys that type a number, in the keyboard's place. A real keyboard types it as well, and its
 *  Enter is done with it. */
export function Keypad({ hasPoint, onKey }: { hasPoint: boolean; onKey: (key: Key) => void }) {
  const editor = useEditor();
  const styles = useStyles();
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const pressed = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const onButton = event.target instanceof Element && event.target.closest("[role=button]");
      if (event.key === "Enter" && !onButton) return editor.closePanel();
      const key = keyOf(event.key);
      if (!key) return;
      event.preventDefault();
      latest.current(key);
    };
    const page = wholePage();
    page?.addEventListener("keydown", pressed);
    return () => page?.removeEventListener("keydown", pressed);
  }, [editor]);
  return (
    <View style={styles.keys}>
      {keys.map((key) =>
        key === "." && !hasPoint ? (
          <View key={key} style={styles.key} />
        ) : (
          <Pressable
            key={key}
            role="button"
            aria-label={names[key] ?? key}
            {...keepsCaret}
            onPress={() => onKey(key)}
            style={[styles.key, styles.onPaper]}
          >
            {key === "erase" ? <Picture icon="erase" size={21} /> : <Words kind="key">{key}</Words>}
          </Pressable>
        ),
      )}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  keys: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: grow(7),
    paddingHorizontal: spacing.close,
  },
  key: {
    flexBasis: "30%",
    flexGrow: 1,
    height: grow(45),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.key,
  },
  onPaper: { backgroundColor: colours.card, boxShadow: `0 1px 0 ${colours.closeShadow}` },
}));
