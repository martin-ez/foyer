import { Pressable, View } from "react-native";
import { stylesFrom } from "../../design/design";
import { SpaceTab } from "../../design/marks";
import { Picture } from "../../design/picture";
import { keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { useView } from "../../household/household-context";
import { hueOf, spaceName } from "../../household/item-facts";
import { useEditor } from "../editor-context";

/** The spaces something can be in, with a tick on the one it's in. Another one takes it at once. */
export function SpacePanel({ spaceId }: { spaceId: string }) {
  const editor = useEditor();
  const styles = useStyles();
  const spaces = useView((view) =>
    [...(view.inbox ? [view.inbox] : []), ...view.spaces].map(({ id, space }) => ({
      id,
      name: spaceName(view, id) || "No name",
      hue: hueOf(view, id),
      isMine: !space?.shared,
    })),
  );
  return (
    <View role="radiogroup" aria-label="Space" style={styles.spaces}>
      {spaces.map(({ id, name, hue, isMine }) => (
        <Pressable
          key={id}
          role="radio"
          aria-checked={id === spaceId}
          {...keepsCaret}
          onPress={() => (id === spaceId ? editor.closePanel() : editor.moveTo(id))}
          style={styles.space}
        >
          <SpaceTab hue={hue} size="tall" />
          <Words kind="choice" numberOfLines={1} style={styles.name}>
            {name}
          </Words>
          {isMine ? <Words kind="detail">Only you</Words> : null}
          {id === spaceId ? <Picture icon="chosen" size={20} line="strong" /> : null}
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, radii, spacing }) => ({
  spaces: { gap: grow(4), paddingVertical: spacing.mark, paddingHorizontal: spacing.edge },
  space: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.mark,
    height: grow(48),
    paddingHorizontal: spacing.heading,
    borderRadius: radii.tool,
    backgroundColor: colours.card,
  },
  name: { flex: 1, minWidth: 0 },
}));
