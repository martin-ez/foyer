import { defaultPaint, type PaintValue } from "@foyer/shared";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import { type Hue, pigmentOf } from "./colours";
import type { Painting } from "./composition";
import { useDesign } from "./design";
import { MeetsAbove } from "./meets-above";
import { Motion } from "./motion";
import { track } from "./moved-look";
import { MovedView } from "./moved-view";
import { followTops, PaintedView, prepareBand, topOf } from "./painted-view";
import { paces, watercolour } from "./tokens";

const { band, dab, open, ticked } = watercolour;
const richer = { opacity: track(0, 1) };

const MixContext = createContext<PaintValue | null>(defaultPaint);

/** Mixes the watercolours in it as `paint` says, or leaves them out while it's null. */
export function PaintMixed({ paint, children }: { paint: PaintValue | null; children: ReactNode }) {
  return <MixContext value={paint}>{children}</MixContext>;
}

/** How the watercolours around a view are mixed, or null where they're left out. */
export function usePaintMix(): PaintValue | null {
  return use(MixContext);
}

/** A function that paints the band of a place or a space before it's shown, so that showing it
 *  doesn't wait. */
export function usePreparePaint(): (seed: string, hue: Hue) => void {
  const { dark } = useDesign();
  const mix = use(MixContext);
  return useCallback(
    (seed, hue) => {
      if (mix) prepareBand(bandOf(seed, hue, dark), mix);
    },
    [mix, dark],
  );
}

/** The watercolour along the top of a place or a space, or only the top `only` points of it. `seed`
 *  decides its shapes, so the same place always looks the same. */
export function PlacePaint({ seed, hue, only }: { seed: string; hue: Hue; only?: number }) {
  const { dark, edges, grow } = useDesign();
  const mix = use(MixContext);
  const place = { left: 0, right: 0, top: edges.paint, height: grow(band.height) };
  return (
    <>
      <PaintedView
        painting={bandOf(seed, hue, dark)}
        mix={mix}
        only={only}
        style={[styles.paint, place]}
      />
      {edges.isPlainAbove && <MeetsItsTop seed={seed} hue={hue} />}
    </>
  );
}

/** The colour the watercolour of a place or a space has at the top of a screen whose device draws
 *  nothing there, or null until it's painted for the first time. */
export function useTopOfPaint(seed: string, hue: Hue): string | null {
  const { dark } = useDesign();
  const mix = use(MixContext);
  const top = useSyncExternalStore(followTops, () => mix && topOf(bandOf(seed, hue, dark), mix));
  const last = useRef(top);
  if (top !== null || !mix) last.current = top;
  return last.current;
}

/** The watercolour of a page by itself: behind the way to sign in, where it reaches down almost half
 *  of the screen, or along the `top` of a wide one. */
export function OpeningPaint({ hue = "today", top = false }: { hue?: Hue; top?: boolean }) {
  const { colours, dark, edges, grow } = useDesign();
  const mix = use(MixContext);
  const painting: Painting = { ...bandOf("foyer", hue, dark), look: "blooms" };
  const along = { left: 0, right: 0, top: edges.paint, height: grow(band.height) };
  return (
    <>
      <PaintedView
        painting={painting}
        mix={mix}
        style={[styles.paint, top ? along : styles.halfway]}
      />
      <MeetsAbove colour={colours.paper} />
    </>
  );
}

/** The pale dab in the corner of a page. An item's gets richer once it's `done` but never bigger, and
 *  what can't be ticked leaves that out. Where the device draws a plain colour above the page, it
 *  starts at the page's top, so that more of it shows than its faint edge. */
export function ItemDab({ seed, hue, done }: { seed: string; hue: Hue; done?: boolean }) {
  const { colours, dark, edges, grow } = useDesign();
  const mix = use(MixContext);
  const rich = useRef<Motion>(null);
  rich.current ??= new Motion(done ? 1 : 0);
  useLayoutEffect(() => rich.current?.to(done ? 1 : 0, paces.richer), [done]);
  const of = { seed, colour: pigmentOf(hue), dark };
  const top = edges.isPlainAbove ? 0 : edges.paint;
  const place = { left: 0, top, width: grow(dab.width), height: grow(dab.height) };
  const style: StyleProp<ViewStyle> = [styles.paint, place];
  return (
    <>
      <PaintedView painting={{ ...of, dab: open }} mix={mix} style={style} />
      {done === undefined ? null : (
        <MovedView motion={rich.current} look={richer} style={styles.over}>
          <PaintedView painting={{ ...of, dab: ticked }} mix={mix} soaks={done} style={style} />
        </MovedView>
      )}
      <MeetsAbove colour={colours.paper} />
    </>
  );
}

function MeetsItsTop({ seed, hue }: { seed: string; hue: Hue }) {
  const { colours } = useDesign();
  return <MeetsAbove colour={useTopOfPaint(seed, hue) ?? colours.paper} />;
}

function bandOf(seed: string, hue: Hue, dark: boolean): Painting {
  return { seed, colour: pigmentOf(hue), dark };
}

const styles = StyleSheet.create({
  paint: { position: "absolute", pointerEvents: "none" },
  halfway: { left: 0, right: 0, top: 0, height: "48%" },
  over: { position: "absolute", left: 0, top: 0, right: 0, pointerEvents: "none" },
});
