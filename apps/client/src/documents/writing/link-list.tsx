import { Pressable, type Role, View } from "react-native";
import { stylesFrom } from "../design/design";
import { SpaceTab } from "../design/marks";
import { keepsCaret } from "../design/views";
import { Words } from "../design/words";
import { useView } from "../household/household-context";
import { hueOf, spaceName } from "../household/item-facts";
import type { Linking } from "./editor";
import { useEditor } from "./editor-context";

/** What someone can link to as they type, above the toolbar, with the one Return takes in the
 *  light. */
export function LinkList({ linking: { choices, lit } }: { linking: Linking }) {
  const editor = useEditor();
  const styles = useStyles();
  const spaces = useView((view) =>
    choices.map(({ id }) => {
      const spaceId = view.item(id)?.spaceId ?? "";
      return { name: spaceName(view, spaceId), hue: hueOf(view, spaceId) };
    }),
  );
  return (
    <View role={"listbox" as Role} aria-label="What to link" style={styles.list}>
      {choices.map(({ id, name }, index) => (
        <Pressable
          key={id}
          role="option"
          aria-selected={index === lit}
          {...keepsCaret}
          onPress={() => editor.linkTo(id)}
          style={[styles.choice, index === lit && styles.lit]}
        >
          <SpaceTab hue={spaces[index]?.hue ?? "inbox"} />
          <Words kind="choice" numberOfLines={1} style={styles.name}>
            {name}
          </Words>
          <Words kind="detail">{spaces[index]?.name}</Words>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, spacing }) => ({
  list: {
    paddingVertical: spacing.close,
    paddingHorizontal: grow(8),
    borderTopWidth: lines.hair,
    borderTopColor: colours.edge,
    backgroundColor: colours.paper,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: grow(11),
    height: grow(46),
    paddingHorizontal: spacing.mark,
    borderRadius: grow(10),
  },
  lit: { backgroundColor: colours.chosen },
  name: { flex: 1, minWidth: 0 },
}));
