import { Image, StyleSheet, View, type ViewStyle } from "react-native";
import { clipped } from "./views";

const paper = require("../../../assets/documents/paper-grain.png");

/** The grain of paper, over the colour of a page or of the desk under it. On the iPad a view's own
 *  styles can't repeat a picture, so its `Grain` draws it. */
export const grain: ViewStyle = {};

/** Draws the grain in a view with `grain`, as the first of what's in it, with the `corners` the view
 *  has. */
export function Grain({ corners }: { corners?: ViewStyle }) {
  return (
    <View style={[StyleSheet.absoluteFill, clipped, styles.passes, corners]}>
      <Image source={paper} resizeMode="repeat" accessible={false} style={styles.grain} />
    </View>
  );
}

/** Does nothing on the iPad, whose grain is a picture. */
export function sharpenGrain(_isDark: boolean): () => void {
  return () => {};
}

const styles = StyleSheet.create({
  grain: { width: "100%", height: "100%" },
  passes: { pointerEvents: "none" },
});
