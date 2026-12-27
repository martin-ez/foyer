import type { PaintValue } from "@foyer/shared";
import { Skia, SkiaPictureView, type SkPicture } from "@shopify/react-native-skia";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type HostInstance,
  PixelRatio,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { openedBySkia } from "../../modules/documents";
import type { Painting } from "./composition";
import { curveAt } from "./curve";
import { elementOf } from "./moved-view";
import type { PaintedSize } from "./paint-order";
import { skiaTook } from "./paint-trial";
import { movesAreInstant } from "./reduced-motion";
import { SkiaPainter } from "./skia-painter";
import { paces } from "./tokens";

type Size = { width: number; height: number };

type Shown = { place: string; shuffle: number; soaks: boolean; picture: SkPicture };

declare global {
  var SkiaViewApi: { setJsiProperty(view: number, name: "picture", value: SkPicture): void };
}

let painter: SkiaPainter | null = null;

/** The painter all the views paint with, ready from the first time it's asked for. */
export function skiaPainter(): SkiaPainter {
  painter ??= new SkiaPainter();
  return painter;
}

/** A view that shows a painting as large as its `style` says. The paint soaks in when it's shuffled,
 *  or as `soaks` turns true. */
export function PaintedView({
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
  const paper = useRef<SkiaPictureView>(null);
  const last = useRef<Shown | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const measure = useCallback(() => {
    if (!view.current) return;
    const { clientWidth: width, clientHeight: height } = elementOf(view.current);
    if (width === 0 || height === 0) return;
    setSize((was) => (was?.width === width && was.height === height ? was : { width, height }));
  }, []);
  useLayoutEffect(measure, [measure]);
  const place = JSON.stringify([painting, size]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `place` stands for `painting` and `size`.
  const painted = useMemo(
    () =>
      size && mix
        ? (soaked: number) => skiaPainter().paint(painting, mix, pixelsOf(size), soaked)
        : null,
    [place, mix],
  );
  useLayoutEffect(() => {
    const was = last.current;
    stop.current?.();
    stop.current = null;
    if (!painted || !mix || !paper.current) {
      last.current = null;
      if (paper.current && was) show(paper.current, blank());
      return;
    }
    const picture = painted(1);
    last.current = { place, shuffle: mix.shuffle, soaks, picture };
    const isSame = was?.place === place;
    const isShuffled = isSame && was.shuffle !== mix.shuffle;
    if (!movesAreInstant() && isSame && (isShuffled || (soaks && !was.soaks))) {
      stop.current = soak(paper.current, painted, isShuffled ? was.picture : null, picture);
    } else {
      show(paper.current, picture);
    }
  }, [painted, mix, place, soaks]);
  useLayoutEffect(() => () => stop.current?.(), []);
  return (
    <View ref={view} aria-hidden onLayout={measure} style={style}>
      <SkiaPictureView ref={paper} style={StyleSheet.absoluteFill} />
    </View>
  );
}

function soak(
  paper: SkiaPictureView,
  painted: (soaked: number) => SkPicture,
  before: SkPicture | null,
  whole: SkPicture,
): () => void {
  const since = performance.now();
  let next = 0;
  const further = () => {
    const share = (performance.now() - since) / paces.soak.duration;
    if (share >= 1) return show(paper, whole);
    const soaked = curveAt(paces.soak.curve, share);
    show(paper, over(before, 1 - 2 * soaked, painted(soaked)));
    next = requestAnimationFrame(further);
  };
  further();
  return () => cancelAnimationFrame(next);
}

function over(before: SkPicture | null, opacity: number, picture: SkPicture): SkPicture {
  if (!before || opacity <= 0) return picture;
  const recorder = Skia.PictureRecorder();
  const canvas = recorder.beginRecording();
  const faded = Skia.Paint();
  faded.setAlphaf(opacity);
  canvas.saveLayer(faded);
  canvas.drawPicture(before);
  canvas.restore();
  canvas.drawPicture(picture);
  return recorder.finishRecordingAsPicture();
}

function blank(): SkPicture {
  const recorder = Skia.PictureRecorder();
  recorder.beginRecording();
  return recorder.finishRecordingAsPicture();
}

function show(paper: SkiaPictureView, picture: SkPicture) {
  globalThis.SkiaViewApi.setJsiProperty(paper.nativeId, "picture", picture);
  if (skiaTook.shown++ === 0) requestAnimationFrame(() => requestAnimationFrame(openedBySkia));
}

function pixelsOf({ width, height }: Size): PaintedSize {
  const density = PixelRatio.get();
  return { width: Math.ceil(width * density), height: Math.ceil(height * density), density };
}
