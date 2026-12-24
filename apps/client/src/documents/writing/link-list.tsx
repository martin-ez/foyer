import { type Role, View } from "react-native";
import { stylesFrom } from "../design/design";
import { SpaceTab } from "../design/marks";
import { Words } from "../design/words";
import { useView } from "../household/household-context";
import { hueOf, spaceName } from "../household/item-facts";
import type { Linking } from "./editor";
import { useEditor } from "./editor-context";
import { Offered } from "./offered";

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
        <Offered key={id} isLit={index === lit} onPress={() => editor.linkTo(id)}>
          <SpaceTab hue={spaces[index]?.hue ?? "inbox"} />
          <Words kind="choice" numberOfLines={1} style={styles.name}>
            {name}
          </Words>
          <Words kind="detail">{spaces[index]?.name}</Words>
        </Offered>
      ))}
    </View>
  );
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  list: {
    paddingVertical: spacing.close,
    paddingHorizontal: grow(8),
  },
  name: { flex: 1, minWidth: 0 },
}));
