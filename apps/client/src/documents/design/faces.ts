const normal = "normal" as const;
const italic = "italic" as const;

/** The faces of Gabarito, in TrueType, each weight and slant in a file of its own, since iPadOS makes
 *  none of them from another. */
export const gabaritoFaces = [
  { path: require("../../../assets/documents/Gabarito-Regular.ttf"), weight: 400, style: normal },
  { path: require("../../../assets/documents/Gabarito-Medium.ttf"), weight: 500, style: normal },
  { path: require("../../../assets/documents/Gabarito-SemiBold.ttf"), weight: 600, style: normal },
  { path: require("../../../assets/documents/Gabarito-Bold.ttf"), weight: 700, style: normal },
  {
    path: require("../../../assets/documents/Gabarito-SemiBoldItalic.ttf"),
    weight: 600,
    style: italic,
  },
  {
    path: require("../../../assets/documents/Gabarito-BoldItalic.ttf"),
    weight: 700,
    style: italic,
  },
];

/** The faces of Shantell Sans, in TrueType. Its bold and slanted letters are as wide as its plain
 *  ones. */
export const shantellFaces = [
  { path: require("../../../assets/documents/ShantellSans-Book.ttf"), weight: 400, style: normal },
  {
    path: require("../../../assets/documents/ShantellSans-BookItalic.ttf"),
    weight: 400,
    style: italic,
  },
  { path: require("../../../assets/documents/ShantellSans-Bold.ttf"), weight: 700, style: normal },
  {
    path: require("../../../assets/documents/ShantellSans-BoldItalic.ttf"),
    weight: 700,
    style: italic,
  },
];
