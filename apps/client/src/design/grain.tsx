import {
  type ImageSourcePropType,
  PixelRatio,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { Store, useStore } from "../frame/store";
import { tile } from "./paint-order";
import { Repeated } from "./repeated";
import { skiaPainter } from "./skia-painter";
import { whenStillInSight } from "./still-in-sight";
import { clipped } from "./views";

const drawn = new Store<ImageSourcePropType>(require("../../assets/paper-grain.png"));

/** The grain of paper, over the colour of a page or of the desk under it. On the iPad a view's own
 *  styles can't repeat a picture, so its `Grain` draws it. */
export const grain: ViewStyle = {};

/** Draws the grain in a view with `grain`, as the first of what's in it, with the `corners` the view
 *  has. */
export function Grain({ corners }: { corners?: ViewStyle }) {
  return (
    <View style={[StyleSheet.absoluteFill, clipped, styles.passes, corners]}>
      <Repeated picture={useStore(drawn)} />
    </View>
  );
}

/** Draws the grain again as sharp as the screen, for the light or the dark, in place of the picture
 *  Foyer opens with, unless what it gives is called before. */
export function sharpenGrain(isDark: boolean): () => void {
  return whenStillInSight(() => {
    const density = PixelRatio.get();
    const uri = `data:image/png;base64,${skiaPainter().grain(isDark, density).encodeToBase64()}`;
    drawn.set({ uri, width: tile, height: tile, scale: density });
  });
}

const styles = StyleSheet.create({
  passes: { pointerEvents: "none" },
});
