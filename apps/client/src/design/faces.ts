const normal = "normal" as const;
const italic = "italic" as const;

/** The faces of Gabarito, in TrueType, each weight and slant in a file of its own, since iPadOS makes
 *  none of them from another. */
export const gabaritoFaces = [
  { path: require("../../assets/Gabarito-Regular.ttf"), weight: 400, style: normal },
  { path: require("../../assets/Gabarito-Medium.ttf"), weight: 500, style: normal },
  { path: require("../../assets/Gabarito-SemiBold.ttf"), weight: 600, style: normal },
  { path: require("../../assets/Gabarito-Bold.ttf"), weight: 700, style: normal },
  {
    path: require("../../assets/Gabarito-SemiBoldItalic.ttf"),
    weight: 600,
    style: italic,
  },
  {
    path: require("../../assets/Gabarito-BoldItalic.ttf"),
    weight: 700,
    style: italic,
  },
];

/** The faces of Shantell Sans, in TrueType. Its bold and slanted letters are as wide as its plain
 *  ones. */
export const shantellFaces = [
  { path: require("../../assets/ShantellSans-Book.ttf"), weight: 400, style: normal },
  {
    path: require("../../assets/ShantellSans-BookItalic.ttf"),
    weight: 400,
    style: italic,
  },
  { path: require("../../assets/ShantellSans-Bold.ttf"), weight: 700, style: normal },
  {
    path: require("../../assets/ShantellSans-BoldItalic.ttf"),
    weight: 700,
    style: italic,
  },
];
