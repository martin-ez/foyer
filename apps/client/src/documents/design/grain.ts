import type { ViewStyle } from "react-native";

const { uri }: { uri: string } = require("../../../assets/documents/paper-grain.png");

/** The grain of paper, over the colour of a page or of the desk under it. */
export const grain = { backgroundImage: `url(${uri})` } as unknown as ViewStyle;
