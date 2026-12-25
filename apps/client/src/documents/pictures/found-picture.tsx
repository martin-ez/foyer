import type { PictureValue } from "@foyer/shared/documents";
import { View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { clipped } from "../design/views";
import { Photo } from "./photo";

/** A picture that search found, small, whose sides are cut off to make it square. */
export function FoundPicture({ picture }: { picture: PictureValue }) {
  const { sizes } = useDesign();
  const styles = useStyles();
  return (
    <View role="img" aria-label="Picture" style={[styles.picture, clipped]}>
      <Photo picture={picture} width={sizes.foundPicture} />
    </View>
  );
}

const useStyles = stylesFrom(({ colours, lines, radii, sizes }) => ({
  picture: {
    width: sizes.foundPicture,
    height: sizes.foundPicture,
    borderRadius: radii.foundPicture,
    boxShadow: `0 0 0 ${lines.hair}px ${colours.pictureEdge}`,
  },
}));
