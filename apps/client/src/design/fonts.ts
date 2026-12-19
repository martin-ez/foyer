import { loadAsync, useFonts } from "expo-font";
import { families } from "./tokens";
import { printedFaces, typedFaces } from "./view-faces";

/** The files of the faces typed text is drawn in on pages, where Skia draws it. */
export const pageTextFaces = {
  regular: require("../../assets/fonts/IBMPlexSans-Regular.ttf"),
  italic: require("../../assets/fonts/IBMPlexSans-Italic.ttf"),
  bold: require("../../assets/fonts/IBMPlexSans-Bold.ttf"),
  boldItalic: require("../../assets/fonts/IBMPlexSans-BoldItalic.ttf"),
};

/** The file of the emoji font, about 5 MB, which pages load only once some text needs it. */
export const emojiFace = require("../../assets/fonts/NotoColorEmoji.ttf");

const viewFonts = [
  {
    fontFamily: families.printed,
    fontDefinitions: printedFaces.map((face) => ({ ...face, style: "normal" as const })),
  },
  {
    fontFamily: families.typed,
    fontDefinitions: typedFaces.map((face) => ({ ...face, style: "normal" as const })),
  },
];

/** Starts loading the fonts views set their text in, so they can be ready by the first view.
 *  `useViewFonts` says whether they loaded. */
export function loadViewFonts() {
  loadAsync(viewFonts).catch(() => {});
}

/** Whether the fonts views set their text in are ready, loading them the first time. Once they
 *  fail to load, views draw in the system's fonts instead, so this is true then too. */
export function useViewFonts(): boolean {
  const [loaded, error] = useFonts(viewFonts);
  return loaded || error !== null;
}
