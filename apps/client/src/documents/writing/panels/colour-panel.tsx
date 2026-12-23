import { type SpaceColour, spaceColours } from "@foyer/shared/documents";
import { Pressable, View } from "react-native";
import type { Hue } from "../../design/colours";
import { stylesFrom } from "../../design/design";
import { SpaceTab } from "../../design/marks";
import { keepsCaret } from "../../design/views";
import { Words } from "../../design/words";
import { useEditor } from "../editor-context";

/** The name of a space's colour, as someone reads it. */
export function colourName(hue: Hue): string {
  return hue.charAt(0).toUpperCase() + hue.slice(1);
}

/** Every colour a space can have, with a ring around its own. */
export function ColourPanel({ spaceId, colour }: { spaceId: string; colour: Hue }) {
  const editor = useEditor();
  const styles = useStyles();
  const card = (each: SpaceColour) => (
    <Pressable
      key={each}
      role="radio"
      aria-checked={each === colour}
      {...keepsCaret}
      onPress={() => editor.setSpaceColour(spaceId, each)}
      style={[styles.colour, each === colour && styles.chosen]}
    >
      <SpaceTab hue={each} size="swatch" />
      <Words kind="colourName" numberOfLines={1}>
        {colourName(each)}
      </Words>
    </Pressable>
  );
  return (
    <View role="radiogroup" aria-label="Colour" style={styles.colours}>
      <View style={styles.row}>{spaceColours.slice(0, inRow).map(card)}</View>
      <View style={styles.row}>{spaceColours.slice(inRow).map(card)}</View>
    </View>
  );
}

const inRow = 4;

const useStyles = stylesFrom(({ colours, grow, lines, radii, sizes, spacing }) => ({
  colours: { gap: grow(8), paddingTop: spacing.heading, paddingHorizontal: spacing.mark },
  row: { flexDirection: "row", gap: grow(8) },
  colour: {
    flex: 1,
    minWidth: 0,
    height: sizes.colour,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.beside,
    borderWidth: lines.strong,
    borderColor: colours.card,
    borderRadius: radii.choice,
    backgroundColor: colours.card,
  },
  chosen: { borderColor: colours.ink },
}));
