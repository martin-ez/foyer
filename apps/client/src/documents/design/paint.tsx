import { defaultPaint, type PaintValue } from "@foyer/shared/documents";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { type Canvas, letGo, PictureCanvas, type Ready, readyToShow, show } from "./canvas";
import { coloursIn, type Hue, pigmentOf } from "./colours";
import { useDesign } from "./design";
import { MeetsAbove } from "./meets-above";
import { Motion } from "./motion";
import { track } from "./moved-look";
import { MovedView } from "./moved-view";
import { PaintQueue } from "./paint-queue";
import { edges as leastEdges, paces, watercolour } from "./tokens";
import {
  colourAlong,
  type Mix,
  type Painting,
  type Picture,
  paint,
  paintInSteps,
} from "./watercolour";

const { band, dab, open, ticked, under } = watercolour;
const shareOverScreen = (under - leastEdges.top) / band.height;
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
  const { colours, dark } = useDesign();
  const top = useTopOfPaint(seed, hue);
  return (
    <>
      <PaintedView painting={bandOf(seed, hue, dark)} />
      <MeetsAbove colour={top ?? colours.paper} />
    </>
  );
}

/** The colour the watercolour of a place or a space has at the top of a screen whose device draws
 *  nothing there, or null until it's painted for the first time. */
export function useTopOfPaint(seed: string, hue: Hue): string | null {
  const { dark } = useDesign();
  const mix = use(MixContext);
  const top = useSyncExternalStore(
    followPainted,
    () => (mix && kept(bandOf(seed, hue, dark), mix)?.top) ?? null,
  );
  const last = useRef(top);
  if (top !== null || !mix) last.current = top;
  return last.current;
}

/** The watercolour of a page by itself: behind the way to sign in, where it reaches down almost half
 *  of the screen, or along the `top` of a wide one. */
export function OpeningPaint({ hue = "today", top = false }: { hue?: Hue; top?: boolean }) {
  const { colours, dark } = useDesign();
  const painting: Painting = { ...bandOf("foyer", hue, dark), look: "blooms" };
  return (
    <>
      <PaintedView painting={painting} style={!top && styles.halfway} />
      <MeetsAbove colour={colours.paper} />
    </>
  );
}

/** The pale dab in the corner of an item's page, richer once it's ticked but never bigger. */
export function ItemDab({ seed, hue, done }: { seed: string; hue: Hue; done: boolean }) {
  const { colours, dark } = useDesign();
  const rich = useRef<Motion>(null);
  rich.current ??= new Motion(done ? 1 : 0);
  useLayoutEffect(() => rich.current?.to(done ? 1 : 0, paces.richer), [done]);
  const of = { ...dab, seed, colour: pigmentOf(hue), dark };
  return (
    <>
      <PaintedView painting={{ ...of, dab: open }} />
      <MovedView motion={rich.current} look={richer} style={styles.over}>
        <PaintedView painting={{ ...of, dab: ticked }} />
      </MovedView>
      <MeetsAbove colour={colours.paper} />
    </>
  );
}

function PaintedView({ painting, style }: { painting: Painting; style?: StyleProp<ViewStyle> }) {
  const { grow, edges } = useDesign();
  const mix = use(MixContext);
  const canvas = useRef<Canvas>(null);
  const shown = useRef("");
  const what = JSON.stringify(painting);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `what` stands for `painting`.
  useLayoutEffect(() => {
    const to = canvas.current;
    if (!to || !mix) return;
    if (shown.current === what) return repaints.ask(to, { painting, mix });
    repaints.forget(to);
    show(to, picture(painting, mix).ready);
    shown.current = what;
  }, [what, mix]);
  useLayoutEffect(() => {
    const to = canvas.current;
    return () => {
      if (to) repaints.forget(to);
    };
  }, []);
  const size: StyleProp<ViewStyle> = {
    ...(painting.dab ? { width: grow(painting.width) } : { right: 0 }),
    height: grow(painting.height),
    top: edges.paint,
  };
  return (
    <View aria-hidden style={[styles.paint, size, style]}>
      <PictureCanvas ref={canvas} />
    </View>
  );
}

function bandOf(seed: string, hue: Hue, dark: boolean): Painting {
  return { ...band, seed, colour: pigmentOf(hue), dark };
}

function mixOf({ strength, edges, colours, variety, shuffle }: PaintValue): Mix {
  return { strength, wet: edges, range: colours, variety, shuffle };
}

type Painted = { ready: Ready; top: string };

const painted = new Map<string, Painted>();
const paintedFollowers = new Set<() => void>();
const mostPainted = 60;

const repaints = new PaintQueue<Canvas, { painting: Painting; mix: Mix }, Painted>({
  *begin({ painting, mix }) {
    return kept(painting, mix) ?? keep(painting, mix, yield* paintInSteps(painting, mix));
  },
  show: (canvas, { ready }) => show(canvas, ready),
});

function followPainted(changed: () => void): () => void {
  paintedFollowers.add(changed);
  return () => paintedFollowers.delete(changed);
}

function picture(painting: Painting, mix: Mix): Painted {
  return kept(painting, mix) ?? keep(painting, mix, paint(painting, mix));
}

function kept(painting: Painting, mix: Mix): Painted | undefined {
  return painted.get(keyOf(painting, mix));
}

function keep(painting: Painting, mix: Mix, picture: Picture): Painted {
  const { paper } = coloursIn(painting.dark);
  const made = { ready: readyToShow(picture), top: colourAlong(picture, shareOverScreen, paper) };
  const [oldest] = painted;
  if (oldest !== undefined && painted.size >= mostPainted) {
    painted.delete(oldest[0]);
    letGo(oldest[1].ready);
  }
  painted.set(keyOf(painting, mix), made);
  for (const follower of [...paintedFollowers]) follower();
  return made;
}

function keyOf(painting: Painting, mix: Mix): string {
  return JSON.stringify([painting, mix]);
}

const styles = StyleSheet.create({
  paint: { position: "absolute", left: 0, pointerEvents: "none" },
  halfway: { top: 0, height: "48%" },
  over: { position: "absolute", left: 0, top: 0, right: 0, pointerEvents: "none" },
});
