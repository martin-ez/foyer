import { type ReactNode, type Ref, useLayoutEffect, useRef } from "react";
import { type HostInstance, type StyleProp, View, type ViewStyle } from "react-native";
import type { Hue } from "./colours";
import { stylesFrom, useDesign } from "./design";
import { Motion } from "./motion";
import { track } from "./moved-look";
import { elementOf } from "./moved-view";
import { movesAreInstant } from "./reduced-motion";
import { paces } from "./tokens";
import { fromCorner } from "./views";

/** A painted part of a chart, in the colour of `hue`, as tall as `style` makes it. When `shape`, a
 *  text that says where it goes, becomes another, it glides to its new place and width. */
export function ChartPart({
  hue,
  shape,
  large = false,
  style,
  children,
}: {
  hue: Hue;
  shape: string;
  /** Whether it's as tall as the strip of the Budget, and not as the bar of a row. */
  large?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const view = useGliding(shape);
  const { part, partEdge, partShade } = colours.hues[hue];
  const painted = {
    backgroundColor: part,
    borderColor: partEdge,
    boxShadow: `inset 0 0 ${grow(large ? 9 : 6)}px ${partShade}`,
  };
  return (
    <View ref={view} style={[styles.part, large && styles.large, painted, fromCorner, style]}>
      {children}
    </View>
  );
}

function useGliding(shape: string): Ref<HostInstance> {
  const view = useRef<HostInstance>(null);
  const kept = useRef<{ left: number; width: number; stop: () => void }>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another shape lies somewhere else.
  useLayoutEffect(() => {
    if (!view.current) return;
    const element = elementOf(view.current);
    const { offsetLeft: left, offsetWidth: width } = element;
    const before = kept.current;
    const now = { left, width, stop: () => {} };
    kept.current = now;
    if (!before) return;
    onceAllAreRead(() => {
      before.stop();
      const moves = width > 0 && (before.left !== left || before.width !== width);
      if (!moves || movesAreInstant()) return;
      const motion = new Motion(0);
      const release = motion.bind(element, {
        translateX: track(before.left - left, 0),
        widen: track(before.width / width, 1),
      });
      now.stop = release;
      motion.to(1, paces.strip, release);
    });
  }, [shape]);
  return view;
}

const starting: (() => void)[] = [];

function onceAllAreRead(start: () => void) {
  if (starting.push(start) > 1) return;
  queueMicrotask(() => {
    for (const each of starting.splice(0)) each();
  });
}

const useStyles = stylesFrom(({ lines, radii }) => ({
  part: { borderWidth: lines.hair, borderRadius: radii.shareBar },
  large: { borderRadius: radii.part },
}));
