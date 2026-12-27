import {
  Image,
  type ImageSourcePropType,
  PixelRatio,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { drawGrain, GrainView } from "../../modules/documents";
import { Store, useStore } from "../frame/store";
import { sideOfTile, tile } from "./paint-order";
import { paintedBy, skia } from "./paint-trial";
import { clipped } from "./views";

const paper = require("../../assets/paper-grain.png");

const isDrawn = new Store(false);

const drawnBySkia = new Store<ImageSourcePropType | null>(null);

let isDarkNow = false;

/** For a trial alone: the grain as Skia draws it, in an image that repeats. */
export function drawGrainWithSkia() {
  const density = PixelRatio.get();
  const image = skia().skiaPainter().grain(isDarkNow, density);
  const uri = `data:image/png;base64,${image.encodeToBase64()}`;
  drawnBySkia.set({ uri, width: tile, height: tile, scale: density });
}

/** The grain of paper, over the colour of a page or of the desk under it. On the iPad a view's own
 *  styles can't repeat a picture, so its `Grain` draws it. */
export const grain: ViewStyle = {};

/** Draws the grain in a view with `grain`, as the first of what's in it, with the `corners` the view
 *  has. */
export function Grain({ corners }: { corners?: ViewStyle }) {
  const bySkia = useStore(drawnBySkia);
  const by = useStore(paintedBy);
  const isSharp = useStore(isDrawn);
  return (
    <View style={[StyleSheet.absoluteFill, clipped, styles.passes, corners]}>
      {by === "Skia" && bySkia ? (
        <Image source={bySkia} resizeMode="repeat" accessible={false} style={styles.grain} />
      ) : isSharp ? (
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
  isDarkNow = isDark;
  if (paintedBy.get() === "Skia") drawGrainWithSkia();
  drawGrain(isDark, sideOfTile(density), density).then((isShown) => {
    if (isShown) isDrawn.set(true);
  });
  return () => {};
}

const styles = StyleSheet.create({
  grain: { width: "100%", height: "100%" },
  passes: { pointerEvents: "none" },
});
