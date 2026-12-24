import type { PaintValue } from "@foyer/shared/documents";
import { useLayoutEffect, useRef } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import type { Painting } from "./composition";
import { hang, takeDown } from "./studio";

export { followTops, prepareBand, topOf } from "./studio";

/** A view that shows a painting as large as its `style` says, or only the top `only` points of it.
 *  The paint soaks in when it's shuffled, or as `soaks` turns true. */
export function PaintedView({
  painting,
  mix,
  only,
  soaks = false,
  style,
}: {
  painting: Painting;
  mix: PaintValue | null;
  only?: number | undefined;
  soaks?: boolean;
  style: StyleProp<ViewStyle>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const soaked = useRef(soaks);
  const what = JSON.stringify(painting);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `what` stands for `painting`.
  useLayoutEffect(() => {
    const soaksNow = soaks && !soaked.current;
    soaked.current = soaks;
    if (canvas.current && mix) hang(canvas.current, { painting, mix, only }, soaksNow);
  }, [what, mix, only, soaks]);
  useLayoutEffect(() => {
    const hung = canvas.current;
    return () => {
      if (hung) takeDown(hung);
    };
  }, []);
  return (
    <View aria-hidden style={style}>
      <canvas ref={canvas} style={{ display: "block", position: "absolute", left: 0, top: 0 }} />
    </View>
  );
}
