import type { PaintValue } from "@foyer/shared";
import { type ISkiaViewApi, SkiaPictureView } from "@shopify/react-native-skia";
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  type HostInstance,
  PixelRatio,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { followSight, isInSight } from "../frame/sight";
import type { Painting } from "./composition";
import { HungPainting } from "./hung-painting";
import { elementOf } from "./moved-view";
import type { PaintedSize } from "./paint-order";
import type { Trim } from "./trim";
import { clipped } from "./views";

declare global {
  /** How Skia's views are given a picture without rendering them again. */
  var SkiaViewApi: ISkiaViewApi;
}

/** A view that shows a painting as large as its `style` says, or what its `trim` leaves of it. The paint
 *  soaks in when it's shuffled, or as `soaks` turns true, and waits while it's out of sight. Its paper
 *  stays as large as it ever was, since Skia leaves paper that changes its size empty until it draws. */
export function PaintedView({
  painting,
  mix,
  soaks = false,
  trim,
  style,
}: {
  painting: Painting;
  mix: PaintValue | null;
  only?: number | undefined;
  soaks?: boolean;
  trim?: Trim | undefined;
  style: StyleProp<ViewStyle>;
}) {
  const view = useRef<HostInstance>(null);
  const paper = useRef<SkiaPictureView>(null);
  const hung = useRef<HungPainting>(null);
  hung.current ??= new HungPainting((picture) => {
    if (paper.current) SkiaViewApi.setJsiProperty(paper.current.nativeId, "picture", picture);
  });
  const [size, setSize] = useState<PaintedSize | null>(null);
  const largest = useRef({ width: 0, height: 0 });
  if (size) {
    const { width, height } = largest.current;
    largest.current = {
      width: Math.max(width, Math.ceil(size.width / size.density)),
      height: Math.max(height, Math.ceil(size.height / size.density)),
    };
  }
  const measure = useCallback(() => {
    if (!view.current) return;
    const { clientWidth, clientHeight } = elementOf(view.current);
    if (clientWidth === 0 || clientHeight === 0) return;
    const density = PixelRatio.get();
    const width = Math.ceil(clientWidth * density);
    const height = Math.ceil(clientHeight * density);
    setSize((last) =>
      last?.width === width && last.height === height ? last : { width, height, density },
    );
  }, []);
  useLayoutEffect(measure, [measure]);
  const inSight = useSyncExternalStore(followSight, isInSight);
  const what = JSON.stringify([painting, trim]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `what` stands for `painting` and `trim`.
  useLayoutEffect(() => {
    if (inSight && size) hung.current?.hang(mix && { painting, mix, size, soaks, trim });
  }, [what, mix, size, soaks, inSight]);
  useLayoutEffect(() => () => hung.current?.takeDown(), []);
  return (
    <View ref={view} aria-hidden onLayout={measure} style={[style, clipped]}>
      <SkiaPictureView ref={paper} style={size ? largest.current : StyleSheet.absoluteFill} />
    </View>
  );
}

/** Nothing on the iPad, which paints a band as it draws the page. */
export function prepareBand(_painting: Painting, _mix: PaintValue): void {}

/** Nothing on the iPad, whose pages go on under its status bar. */
export function topOf(_painting: Painting, _mix: PaintValue): string | null {
  return null;
}

/** Follows nothing on the iPad, where `topOf` never changes. */
export function followTops(_changed: () => void): () => void {
  return () => {};
}
