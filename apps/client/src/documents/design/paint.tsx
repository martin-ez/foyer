import { defaultPaint, type PaintValue } from "@foyer/shared/documents";
import { createContext, type ReactNode, use, useCallback, useLayoutEffect, useRef } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { type Hue, pigmentOf } from "./colours";
import { useDesign } from "./design";
import { Motion } from "./motion";
import { track } from "./moved-look";
import { MovedView } from "./moved-view";
import { paces, watercolour } from "./tokens";
import { type Mix, type Painting, paint } from "./watercolour";

const { band, dab, open, ticked, under } = watercolour;
const richer = { opacity: track(0, 1) };

const MixContext = createContext<Mix | null>(mixOf(defaultPaint));

/** Mixes the watercolours in it as `paint` says, or leaves them out while it's null. */
export function PaintMixed({ paint, children }: { paint: PaintValue | null; children: ReactNode }) {
  return <MixContext value={paint && mixOf(paint)}>{children}</MixContext>;
}

/** A function that paints the band of a place or a space before it's shown, so that showing it
 *  doesn't wait. */
export function usePreparePaint(): (seed: string, hue: Hue) => void {
  const { dark } = useDesign();
  const mix = use(MixContext);
  return useCallback(
    (seed, hue) => {
      if (mix) picture(bandOf(seed, hue, dark), mix);
    },
    [mix, dark],
  );
}

/** The watercolour along the top of a place or a space. `seed` decides its shapes, so the same
 *  place always looks the same. */
export function PlacePaint({ seed, hue }: { seed: string; hue: Hue }) {
  const { dark } = useDesign();
  return <Painted painting={bandOf(seed, hue, dark)} />;
}

/** The watercolour behind the way to sign in, which reaches down almost half of the screen. */
export function OpeningPaint() {
  const { dark } = useDesign();
  const painting: Painting = { ...bandOf("foyer", "today", dark), look: "blooms" };
  return <Painted painting={painting} style={styles.halfway} />;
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

function Painted({ painting, style }: { painting: Painting; style?: StyleProp<ViewStyle> }) {
  const { grow, edges } = useDesign();
  const mix = use(MixContext);
  const canvas = useRef<HTMLCanvasElement>(null);
  const key = keyOf(painting, mix);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `painting` and `mix`.
  useLayoutEffect(() => {
    const to = canvas.current;
    if (!to || !mix) return;
    const from = picture(painting, mix);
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
    <View aria-hidden style={[styles.paint, size, style]}>
      <canvas ref={canvas} style={{ display: "block", width: "100%", height: "100%" }} />
    </View>
  );
}

function bandOf(seed: string, hue: Hue, dark: boolean): Painting {
  return { ...band, seed, colour: pigmentOf(hue), dark };
}

function mixOf({ strength, edges, colours, variety, shuffle }: PaintValue): Mix {
  return { strength, wet: edges, range: colours, variety, shuffle };
}

const painted = new Map<string, HTMLCanvasElement>();
const mostPainted = 60;

function picture(painting: Painting, mix: Mix): HTMLCanvasElement {
  const key = keyOf(painting, mix);
  const kept = painted.get(key);
  if (kept) return kept;
  const { width, height, data } = paint(painting, mix);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pixels = new ImageData(new Uint8ClampedArray(data), width, height);
  canvas.getContext("2d")?.putImageData(pixels, 0, 0);
  const [oldest] = painted.keys();
  if (oldest !== undefined && painted.size >= mostPainted) painted.delete(oldest);
  painted.set(key, canvas);
  return canvas;
}

function keyOf(painting: Painting, mix: Mix | null): string {
  return JSON.stringify([painting, mix]);
}

const styles = StyleSheet.create({
  paint: { position: "absolute", left: 0, pointerEvents: "none" },
  halfway: { top: 0, height: "48%" },
  over: { position: "absolute", left: 0, top: 0, right: 0, pointerEvents: "none" },
});
