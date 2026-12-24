import { spaceColours } from "@foyer/shared/documents";
import { Pressable, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import { SpaceTab } from "../design/marks";
import { turnsWithSpace } from "../design/views";
import { Words } from "../design/words";
import { useEditor } from "../writing/editor-context";

/** The name of a space's colour, as someone reads it. */
export function colourName(hue: Hue): string {
  return hue.charAt(0).toUpperCase() + hue.slice(1);
}

/** Every colour a space can have, with a ring around its own. */
export function ColourChoices({ spaceId, colour }: { spaceId: string; colour: Hue }) {
  const editor = useEditor();
  const styles = useStyles();
  return (
    <View role="radiogroup" aria-label="Colour" style={styles.colours}>
      {spaceColours.map((each) => {
        const choose = () => editor.setSpaceColour(spaceId, each);
        return (
          <Pressable
            key={each}
            role="radio"
            aria-checked={each === colour}
            onPress={choose}
            {...turnsWithSpace(choose)}
            style={styles.colour}
          >
            {each === colour ? <View style={styles.ring} /> : null}
            <SpaceTab hue={each} size="swatch" />
            <Words kind="underMark" numberOfLines={1}>
              {colourName(each)}
            </Words>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, sizes, spacing }) => ({
  colours: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: grow(4),
    paddingTop: spacing.names,
    paddingBottom: spacing.close,
    paddingHorizontal: grow(4),
  },
  colour: {
    flexBasis: "25%",
    flexGrow: 1,
    minWidth: grow(66),
    height: sizes.colour,
    alignItems: "center",
    justifyContent: "center",
    gap: grow(7),
    borderRadius: radii.tool,
  },
  ring: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderWidth: lines.strong,
    borderColor: colours.ink,
    borderRadius: radii.tool,
  },
}));
