import type { PaintValue } from "@foyer/shared";
import {
  type ComponentProps,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type HostInstance,
  PixelRatio,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import {
  openStudio,
  type PaintingToShow,
  preparePainting,
  PaintedView as ShownPainting,
} from "../../modules/documents";
import { useStore } from "../frame/store";
import type { Painting } from "./composition";
import { curveAt } from "./curve";
import { metalShaders } from "./metal-shaders";
import { elementOf } from "./moved-view";
import { noiseTile } from "./paint-order";
import { paintedBy, skia } from "./paint-trial";
import { paintingToShow } from "./painting-to-show";
import { paces } from "./tokens";

type Size = { width: number; height: number };

const framesOfSoaking = Math.ceil((paces.soak.duration * 60) / 1000);
const soaking = Array.from({ length: framesOfSoaking + 1 }, (_, frame) =>
  curveAt(paces.soak.curve, frame / framesOfSoaking),
);

let lastBand: Size | null = null;

openStudio({ shaders: metalShaders, soaking, appearing: paces.fade.duration }, noiseTile());

/** For a trial alone: a painting by whichever of the two paints now. */
export function PaintedView(props: ComponentProps<typeof PaintedBySwift>) {
  const by = useStore(paintedBy);
  const Shown = by === "Skia" ? skia().PaintedView : PaintedBySwift;
  return <Shown {...props} />;
}

/** A view that shows a painting as large as its `style` says. The paint soaks in when it's shuffled,
 *  or as `soaks` turns true. */
function PaintedBySwift({
  painting,
  mix,
  soaks = false,
  style,
}: {
  painting: Painting;
  mix: PaintValue | null;
  only?: number | undefined;
  soaks?: boolean;
  style: StyleProp<ViewStyle>;
}) {
  const view = useRef<HostInstance>(null);
  const [size, setSize] = useState<Size | null>(null);
  const measure = useCallback(() => {
    if (!view.current) return;
    const { clientWidth: width, clientHeight: height } = elementOf(view.current);
    if (width === 0 || height === 0) return;
    setSize((last) => (last?.width === width && last.height === height ? last : { width, height }));
  }, []);
  useLayoutEffect(measure, [measure]);
  const what = JSON.stringify(painting);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `what` stands for `painting`.
  const shown = useMemo(() => size && mix && toShow(painting, mix, size), [what, mix, size]);
  const isBand = !painting.dab && !painting.look;
  useLayoutEffect(() => {
    if (isBand && size) lastBand = size;
  }, [isBand, size]);
  return (
    <View ref={view} aria-hidden onLayout={measure} style={style}>
      <ShownPainting painting={shown} soaks={soaks} style={StyleSheet.absoluteFill} />
    </View>
  );
}

/** Paints the band of a place before it's shown, as large as the last one that was. */
export function prepareBand(painting: Painting, mix: PaintValue): void {
  if (lastBand) preparePainting(toShow(painting, mix, lastBand));
}

/** Nothing on the iPad, whose pages go on under its status bar. */
export function topOf(_painting: Painting, _mix: PaintValue): string | null {
  return null;
}

/** Follows nothing on the iPad, where `topOf` never changes. */
export function followTops(_changed: () => void): () => void {
  return () => {};
}

function toShow(painting: Painting, mix: PaintValue, size: Size): PaintingToShow {
  return paintingToShow(painting, mix, size, PixelRatio.get());
}
