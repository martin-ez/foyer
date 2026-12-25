import { Image, PixelRatio, StyleSheet, View, type ViewStyle } from "react-native";
import { drawGrain, GrainView } from "../../modules/documents";
import { Store, useStore } from "../frame/store";
import { sideOfTile } from "./paint-order";
import { clipped } from "./views";

const paper = require("../../assets/paper-grain.png");

const isDrawn = new Store(false);

/** The grain of paper, over the colour of a page or of the desk under it. On the iPad a view's own
 *  styles can't repeat a picture, so its `Grain` draws it. */
export const grain: ViewStyle = {};

/** Draws the grain in a view with `grain`, as the first of what's in it, with the `corners` the view
 *  has. */
export function Grain({ corners }: { corners?: ViewStyle }) {
  return (
    <View style={[StyleSheet.absoluteFill, clipped, styles.passes, corners]}>
      {useStore(isDrawn) ? (
        <GrainView style={styles.grain} />
      ) : (
        <Image source={paper} resizeMode="repeat" accessible={false} style={styles.grain} />
      )}
    </View>
  );
}

/** Draws the grain again as sharp as the screen, for the light or the dark, in place of the picture
 *  Foyer opens with. */
export function sharpenGrain(isDark: boolean): () => void {
  const density = PixelRatio.get();
  drawGrain(isDark, sideOfTile(density), density).then((isShown) => {
    if (isShown) isDrawn.set(true);
  });
  return () => {};
}

const styles = StyleSheet.create({
  grain: { width: "100%", height: "100%" },
  passes: { pointerEvents: "none" },
});
