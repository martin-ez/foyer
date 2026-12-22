import { defaultPaint, type PaintValue } from "@foyer/shared/documents";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { type Hue, pigmentOf } from "./colours";
import { useDesign } from "./design";
import { Motion } from "./motion";
import { track } from "./moved-look";
import { MovedView } from "./moved-view";
import { PaintQueue } from "./paint-queue";
import { paces, watercolour } from "./tokens";
import { type Mix, type Painting, type Picture, paint, paintInSteps } from "./watercolour";

const { band, dab, open, ticked, under } = watercolour;
const richer = { opacity: track(0, 1) };

const MixContext = createContext<Mix | null>(mixOf(defaultPaint));

/** Mixes the watercolours in it as `paint` says, or leaves them out while it's null. */
export function PaintMixed({ paint, children }: { paint: PaintValue | null; children: ReactNode }) {
  const mix = useMemo(() => paint && mixOf(paint), [paint]);
  return <MixContext value={mix}>{children}</MixContext>;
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
  const shown = useRef("");
  const what = JSON.stringify(painting);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `what` stands for `painting`.
  useLayoutEffect(() => {
    const to = canvas.current;
    if (!to || !mix) return;
    if (shown.current === what) return repaints.ask(to, { painting, mix });
    repaints.forget(to);
    show(to, picture(painting, mix));
    shown.current = what;
  }, [what, mix]);
  useLayoutEffect(() => {
    const to = canvas.current;
    return () => {
      if (to) repaints.forget(to);
    };
  }, []);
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

const repaints = new PaintQueue<
  HTMLCanvasElement,
  { painting: Painting; mix: Mix },
  HTMLCanvasElement
>({
  *begin({ painting, mix }) {
    return kept(painting, mix) ?? keep(painting, mix, yield* paintInSteps(painting, mix));
  },
  show,
});

function show(canvas: HTMLCanvasElement, from: HTMLCanvasElement) {
  canvas.width = from.width;
  canvas.height = from.height;
  canvas.getContext("2d")?.drawImage(from, 0, 0);
}

function picture(painting: Painting, mix: Mix): HTMLCanvasElement {
  return kept(painting, mix) ?? keep(painting, mix, paint(painting, mix));
}

function kept(painting: Painting, mix: Mix): HTMLCanvasElement | undefined {
  return painted.get(keyOf(painting, mix));
}

function keep(painting: Painting, mix: Mix, { width, height, data }: Picture): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pixels = new ImageData(new Uint8ClampedArray(data), width, height);
  canvas.getContext("2d")?.putImageData(pixels, 0, 0);
  const [oldest] = painted.keys();
  if (oldest !== undefined && painted.size >= mostPainted) painted.delete(oldest);
  painted.set(keyOf(painting, mix), canvas);
  return canvas;
}

function keyOf(painting: Painting, mix: Mix): string {
  return JSON.stringify([painting, mix]);
}

const styles = StyleSheet.create({
  paint: { position: "absolute", left: 0, pointerEvents: "none" },
  halfway: { top: 0, height: "48%" },
  over: { position: "absolute", left: 0, top: 0, right: 0, pointerEvents: "none" },
});
