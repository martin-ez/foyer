import { Dimensions, Image, type ImageSourcePropType, StyleSheet } from "react-native";

const screen = Dimensions.get("screen");
const side = Math.max(screen.width, screen.height);

/** Repeats a picture over a view. The image in it is as large as the screen, since React Native
 *  scales the picture down to an image that's smaller than it. */
export function Repeated({ picture }: { picture: ImageSourcePropType }) {
  return <Image source={picture} resizeMode="repeat" accessible={false} style={styles.image} />;
}

const styles = StyleSheet.create({
  image: { width: side, height: side, minWidth: "100%", minHeight: "100%" },
});
