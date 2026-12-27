import { Image, type ImageSourcePropType, StyleSheet, useWindowDimensions } from "react-native";
import { tile } from "./paint-order";

/** Repeats a picture over a view, a tile beside the other. On Android, React Native makes a new
 *  picture as large as the view out of one that repeats, too many for the GPU to keep. */
export function Repeated({ picture }: { picture: ImageSourcePropType }) {
  const { width, height } = useWindowDimensions();
  const across = Math.ceil(width / tile);
  return Array.from({ length: across * Math.ceil(height / tile) }, (_, at) => {
    const [left, top] = [(at % across) * tile, Math.floor(at / across) * tile];
    return (
      <Image
        key={`${left} ${top}`}
        source={picture}
        fadeDuration={0}
        accessible={false}
        style={[styles.tile, { left, top }]}
      />
    );
  });
}

const styles = StyleSheet.create({
  tile: { position: "absolute", width: tile, height: tile },
});
