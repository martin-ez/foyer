import { StyleSheet, View } from "react-native";
import { Sinking } from "../design/buttons";
import { Picture, type PictureName } from "../design/pictures";
import { chosen, stuck } from "../design/styles";
import { boxShadow, colours, lines, radii, sizes, spacing } from "../design/tokens";
import { inkColours, usePencilChoice } from "./pencil-choice";

/** A pen's tools on the web, docked at the foot of the page in sticker paper: its three inks, the
 *  even line and the eraser, as buttons. An ink writes with the pen in it, or with the even line
 *  while that's chosen, which a second press puts down again, as it does the eraser. */
export function InkPalette() {
  const [choice, choose] = usePencilChoice();
  const erasing = choice.tool === "eraser";
  const evenLine = choice.tool === "monoline";
  return (
    <View accessibilityRole="toolbar" accessibilityLabel="Ink" style={styles.palette}>
      {inkColours.map(({ name, colour }) => {
        const inUse = !erasing && choice.colour === colour;
        const ink = hexOf(colour);
        return (
          <Sinking
            key={name}
            accessibilityRole="button"
            accessibilityLabel={`${name} ink`}
            aria-pressed={inUse}
            onPress={() => choose({ colour, tool: erasing ? "pen" : choice.tool })}
            look={() => styles.tool}
          >
            <View
              style={[
                styles.swatch,
                { backgroundColor: ink },
                inUse ? { boxShadow: ringOf(ink) } : null,
              ]}
            />
          </Sinking>
        );
      })}
      <View style={styles.divider} />
      <ToolButton
        label="Even line"
        picture="evenLine"
        inUse={evenLine}
        onPress={() => choose({ tool: evenLine ? "pen" : "monoline" })}
      />
      <ToolButton
        label="Eraser"
        picture="eraser"
        inUse={erasing}
        onPress={() => choose({ tool: erasing ? "pen" : "eraser" })}
      />
    </View>
  );
}

function ToolButton({
  label,
  picture,
  inUse,
  onPress,
}: {
  label: string;
  picture: PictureName;
  inUse: boolean;
  onPress: () => void;
}) {
  return (
    <Sinking
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-pressed={inUse}
      onPress={onPress}
      look={() => [styles.tool, inUse ? styles.inUse : null]}
    >
      <Picture picture={picture} size={sizes.icon.large} colour={colours.strong} />
    </Sinking>
  );
}

function ringOf(ink: string): string {
  const { ringGap } = sizes.inkPalette;
  return boxShadow([
    { x: 0, y: 0, blur: 0, spread: ringGap, colour: colours.page },
    { x: 0, y: 0, blur: 0, spread: ringGap + lines.stroke, colour: ink },
  ]);
}

function hexOf(colour: number): string {
  return `#${colour.toString(16).padStart(6, "0")}`;
}

const styles = StyleSheet.create({
  palette: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    padding: spacing.extraSmall,
    borderRadius: radii.round,
    backgroundColor: colours.sticker,
    ...stuck,
  },
  tool: {
    width: sizes.touchTarget,
    height: sizes.touchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radii.round,
  },
  inUse: chosen,
  swatch: {
    width: sizes.inkPalette.swatch,
    height: sizes.inkPalette.swatch,
    borderRadius: radii.round,
  },
  divider: {
    width: lines.hairline,
    height: sizes.inkPalette.divider,
    marginHorizontal: spacing.extraSmall,
    backgroundColor: colours.rule,
  },
});
