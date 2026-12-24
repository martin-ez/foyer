import type { ViewStyle } from "react-native";

const { uri }: { uri: string } = require("../../../assets/documents/paper-grain.png");

/** The grain of paper, over the colour of a page or of the desk under it. */
export const grain = { backgroundImage: `url(${uri})` } as unknown as ViewStyle;

/** Draws the grain in views whose styles can't, first of what's in a view with `grain`. A browser's
 *  can, so there it's nothing. */
export function Grain(_: { corners?: ViewStyle }) {
  return null;
}
