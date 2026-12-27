import type { PaintValue } from "@foyer/shared";
import { useLayoutEffect, useRef } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import type { Painting } from "./composition";
import { hang, takeDown } from "./studio";
import type { Trim } from "./trim";

export { followTops, prepareBand, topOf } from "./studio";

/** A view that shows a painting as large as its `style` says, or only the top `only` points of it,
 *  and of that, what its `trim` leaves. The paint soaks in when it's shuffled, or as `soaks` turns true. */
export function PaintedView({
  painting,
  mix,
  only,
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
    <View aria-hidden style={[style, trim && trimmed(trim)]}>
      <canvas ref={canvas} style={{ display: "block", position: "absolute", left: 0, top: 0 }} />
    </View>
  );
}

function trimmed({ sides, shows }: Trim): ViewStyle {
  const down = (index: number, all: readonly number[]) => share(index / (all.length - 1));
  const left = sides?.left.map((x, index, all) => `${x.toFixed(1)}px ${down(index, all)}`) ?? [];
  const right = sides?.right.map(
    (x, index, all) => `calc(100% - ${x.toFixed(1)}px) ${down(index, all)}`,
  );
  const fades = shows?.is.map(
    (opacity, index) => `rgb(0 0 0 / ${opacity}) ${share(shows.at[index] ?? 1)}`,
  );
  return {
    ...(right ? { clipPath: `polygon(${[...left, ...right.reverse()].join(", ")})` } : {}),
    ...(fades ? { maskImage: `linear-gradient(${fades.join(", ")})` } : {}),
  } as ViewStyle;
}

function share(of: number): string {
  return `${(of * 100).toFixed(2)}%`;
}
