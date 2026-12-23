import type { ViewStyle } from "react-native";
import type { Design } from "./design";

type Parts = Pick<Design, "colours" | "grow" | "lines" | "radii">;

/** Hatched paper, behind what Foyer only shows, such as an event from another Google calendar. */
export function hatched({ colours, grow, lines, radii }: Parts): ViewStyle {
  const line = `${colours.hatching} 0 ${lines.hair}px`;
  const gap = `transparent ${lines.hair}px ${grow(betweenLines)}px`;
  return {
    borderRadius: radii.onlyShown,
    backgroundColor: colours.onlyShown,
    backgroundImage: `repeating-linear-gradient(135deg, ${line}, ${gap})`,
  } as ViewStyle;
}

/** Hatched paper with a dashed edge around it. */
export function onlyShown(design: Parts): ViewStyle {
  return {
    ...hatched(design),
    borderWidth: design.lines.hair,
    borderStyle: "dashed",
    borderColor: design.colours.dashes,
  };
}

const betweenLines = 7;
