import { useFonts } from "expo-font";
import { families } from "./tokens";

const printedFaces = [
  { path: require("../../assets/fonts/IBMPlexSansCondensed-Light.ttf"), weight: 300 },
  { path: require("../../assets/fonts/IBMPlexSansCondensed-Regular.ttf"), weight: 400 },
  { path: require("../../assets/fonts/IBMPlexSansCondensed-Medium.ttf"), weight: 500 },
  { path: require("../../assets/fonts/IBMPlexSansCondensed-SemiBold.ttf"), weight: 600 },
];

const typedFaces = [
  { path: require("../../assets/fonts/IBMPlexSans-Regular.ttf"), weight: 400 },
  { path: require("../../assets/fonts/IBMPlexSans-Medium.ttf"), weight: 500 },
  { path: require("../../assets/fonts/IBMPlexSans-SemiBold.ttf"), weight: 600 },
  { path: require("../../assets/fonts/IBMPlexSans-Bold.ttf"), weight: 700 },
];

/** The files of the faces typed text is drawn in on pages, where Skia draws it. */
export const pageTextFaces = {
  regular: require("../../assets/fonts/IBMPlexSans-Regular.ttf"),
  italic: require("../../assets/fonts/IBMPlexSans-Italic.ttf"),
  bold: require("../../assets/fonts/IBMPlexSans-Bold.ttf"),
  boldItalic: require("../../assets/fonts/IBMPlexSans-BoldItalic.ttf"),
};

/** The file of the emoji font, about 5 MB, which pages load only once some text needs it. */
export const emojiFace = require("../../assets/fonts/NotoColorEmoji.ttf");

/** Whether the fonts views set their text in are ready, loading them the first time. Once they
 *  fail to load, views draw in the system's fonts instead, so this is true then too. */
export function useViewFonts(): boolean {
  const [loaded, error] = useFonts([
    {
      fontFamily: families.printed,
      fontDefinitions: printedFaces.map((face) => ({ ...face, style: "normal" as const })),
    },
    {
      fontFamily: families.typed,
      fontDefinitions: typedFaces.map((face) => ({ ...face, style: "normal" as const })),
    },
  ]);
  return loaded || error !== null;
}
