import { useId } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { Defs, Path, Pattern, Rect, Svg } from "react-native-svg";
import { type Design, useDesign } from "./design";
import { clipped } from "./views";

type Parts = Pick<Design, "colours" | "grow" | "lines" | "radii">;

/** Hatched paper, behind what Foyer only shows, such as an event from another Google calendar. On
 *  the iPad, its lines are what `Hatching` draws. */
export function hatched({ colours, radii }: Parts): ViewStyle {
  return { borderRadius: radii.onlyShown, backgroundColor: colours.onlyShown };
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

/** Dashes what a view has at one edge alone, which the iPad leaves whole. */
export const dashedEdge: ViewStyle = {};

/** Draws the lines of hatched paper in a view that's `hatched`, as the first of what's in it. */
export function Hatching() {
  const { colours, grow, lines, radii } = useDesign();
  const lined = useId();
  const between = grow(betweenLines);
  return (
    <View style={[StyleSheet.absoluteFill, clipped, { borderRadius: radii.onlyShown }, passes]}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern
            id={lined}
            width={between}
            height={between}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <Path
              d={`M${lines.hair / 2} 0V${between}`}
              stroke={colours.hatching}
              strokeWidth={lines.hair}
            />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${lined})`} />
      </Svg>
    </View>
  );
}

const passes: ViewStyle = { pointerEvents: "none" };

const betweenLines = 7;
