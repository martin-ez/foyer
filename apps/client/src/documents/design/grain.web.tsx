import type { ViewStyle } from "react-native";
import { followGrain } from "./studio";

const { uri }: { uri: string } = require("../../../assets/documents/paper-grain.png");

const drawn = "--paper-grain";

/** The grain of paper, over the colour of a page or of the desk under it. */
export const grain = {
  backgroundImage: `var(${drawn}, url(${uri}))`,
  backgroundSize: "256px 256px",
} as unknown as ViewStyle;

/** Draws the grain in views whose styles can't, first of what's in a view with `grain`. A browser's
 *  can, so there it's nothing. */
export function Grain(_: { corners?: ViewStyle }) {
  return null;
}

/** Draws the grain again as sharp as the screen, for the light or the dark, in place of the picture
 *  Foyer opens with, until what it gives is called. */
export function sharpenGrain(isDark: boolean): () => void {
  let address = "";
  const { style } = document.documentElement;
  const drop = followGrain(isDark, (picture) => {
    const before = address;
    address = URL.createObjectURL(picture);
    style.setProperty(drawn, `url(${address})`);
    if (before) URL.revokeObjectURL(before);
  });
  return () => {
    drop();
    style.removeProperty(drawn);
    if (address) URL.revokeObjectURL(address);
  };
}
