import { useLayoutEffect, useRef } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { type Hue, pigmentOf } from "./colours";
import { useDesign } from "./design";
import { Motion } from "./motion";
import { track } from "./moved-look";
import { MovedView } from "./moved-view";
import { paces, watercolour } from "./tokens";
import { type Painting, paint } from "./watercolour";

const { band, dab, mix, open, ticked, under } = watercolour;
const richer = { opacity: track(0, 1) };

const painted = new Map<string, HTMLCanvasElement>();

/** Paints the band of a place or a space before it's shown, so that showing it doesn't wait. */
export function preparePaint(seed: string, hue: Hue, dark: boolean) {
  picture(bandOf(seed, hue, dark));
}

/** The watercolour along the top of a place or a space. `seed` decides its shapes, so the same
 *  place always looks the same. */
export function PlacePaint({ seed, hue }: { seed: string; hue: Hue }) {
  const { dark } = useDesign();
  return <Painted painting={bandOf(seed, hue, dark)} />;
}

/** The pale dab in the corner of an item's page, richer once it's ticked but never bigger. */
export function ItemDab({ seed, hue, done }: { seed: string; hue: Hue; done: boolean }) {
  const { dark } = useDesign();
  const rich = useRef<Motion>(null);
  rich.current ??= new Motion(done ? 1 : 0);
  useLayoutEffect(() => rich.current?.to(done ? 1 : 0, paces.richer), [done]);
  const of = { ...dab, seed, colour: pigmentOf(hue), dark };
  return (
    <>
      <Painted painting={{ ...of, dab: open }} />
      <MovedView motion={rich.current} look={richer} style={styles.over}>
        <Painted painting={{ ...of, dab: ticked }} />
      </MovedView>
    </>
  );
}

function Painted({ painting }: { painting: Painting }) {
  const { grow, edges } = useDesign();
  const canvas = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(painting);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `painting`.
  useLayoutEffect(() => {
    const from = picture(painting);
    const to = canvas.current;
    if (!to) return;
    to.width = from.width;
    to.height = from.height;
    to.getContext("2d")?.drawImage(from, 0, 0);
  }, [key]);
  const size: StyleProp<ViewStyle> = {
    width: painting.dab ? grow(painting.width) : "100%",
    height: grow(painting.height),
    top: Math.min(0, edges.top - under),
  };
  return (
    <View aria-hidden style={[styles.paint, size]}>
      <canvas ref={canvas} style={{ display: "block", width: "100%", height: "100%" }} />
    </View>
  );
}

function bandOf(seed: string, hue: Hue, dark: boolean): Painting {
  return { ...band, seed, colour: pigmentOf(hue), dark };
}

function picture(painting: Painting): HTMLCanvasElement {
  const key = JSON.stringify(painting);
  const kept = painted.get(key);
  if (kept) return kept;
  const { width, height, data } = paint(painting, mix);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pixels = new ImageData(new Uint8ClampedArray(data), width, height);
  canvas.getContext("2d")?.putImageData(pixels, 0, 0);
  painted.set(key, canvas);
  return canvas;
}

const styles = StyleSheet.create({
  paint: { position: "absolute", left: 0, pointerEvents: "none" },
  over: { position: "absolute", left: 0, top: 0, right: 0, pointerEvents: "none" },
});
