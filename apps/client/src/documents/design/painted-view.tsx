import type { PaintValue } from "@foyer/shared/documents";
import { useLayoutEffect, useRef } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";
import { type Canvas, letGo, PictureCanvas, type Ready, readyToShow, show } from "./canvas";
import { coloursIn } from "./colours";
import type { Painting } from "./composition";
import { PaintQueue } from "./paint-queue";
import { edges, watercolour } from "./tokens";
import { colourAlong, type Picture, paint, paintInSteps } from "./watercolour";

type Painted = { ready: Ready; top: string };

type Wanted = { painting: Painting; mix: PaintValue };

const { band, dab, under } = watercolour;
const shareOverScreen = (under - edges.top) / band.height;
const mostPainted = 60;

const painted = new Map<string, Painted>();
const followers = new Set<() => void>();

const repaints = new PaintQueue<Canvas, Wanted, Painted>({
  *begin(wanted) {
    return (
      painted.get(keyOf(wanted)) ??
      keep(wanted, yield* paintInSteps(sized(wanted.painting), wanted.mix))
    );
  },
  show: (canvas, { ready }) => show(canvas, ready),
});

/** A view that shows a painting stretched over the room its `style` gives it. On the web it also
 *  soaks in. */
export function PaintedView({
  painting,
  mix,
  style,
}: {
  painting: Painting;
  mix: PaintValue | null;
  only?: number | undefined;
  soaks?: boolean;
  style: StyleProp<ViewStyle>;
}) {
  const canvas = useRef<Canvas>(null);
  const shown = useRef("");
  const what = JSON.stringify(painting);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `what` stands for `painting`.
  useLayoutEffect(() => {
    const to = canvas.current;
    if (!to || !mix) return;
    if (shown.current === what) return repaints.ask(to, { painting, mix });
    repaints.forget(to);
    show(to, pictureOf({ painting, mix }).ready);
    shown.current = what;
  }, [what, mix]);
  useLayoutEffect(() => {
    const to = canvas.current;
    return () => {
      if (to) repaints.forget(to);
    };
  }, []);
  return (
    <View aria-hidden style={style}>
      <PictureCanvas ref={canvas} />
    </View>
  );
}

/** Paints the band of a place before it's shown. */
export function prepareBand(painting: Painting, mix: PaintValue): void {
  pictureOf({ painting, mix });
}

/** The colour a band has where a device keeps the screen for its status bar, or null until it's
 *  painted. */
export function topOf(painting: Painting, mix: PaintValue): string | null {
  return painted.get(keyOf({ painting, mix }))?.top ?? null;
}

/** Calls `changed` as another picture is painted, until what it gives is called. */
export function followTops(changed: () => void): () => void {
  followers.add(changed);
  return () => followers.delete(changed);
}

function pictureOf(wanted: Wanted): Painted {
  return painted.get(keyOf(wanted)) ?? keep(wanted, paint(sized(wanted.painting), wanted.mix));
}

function keep(wanted: Wanted, picture: Picture): Painted {
  const { paper } = coloursIn(wanted.painting.dark);
  const made = { ready: readyToShow(picture), top: colourAlong(picture, shareOverScreen, paper) };
  const [oldest] = painted;
  if (oldest !== undefined && painted.size >= mostPainted) {
    painted.delete(oldest[0]);
    letGo(oldest[1].ready);
  }
  painted.set(keyOf(wanted), made);
  for (const follower of [...followers]) follower();
  return made;
}

function sized(painting: Painting) {
  return { ...painting, ...(painting.dab ? dab : band) };
}

function keyOf(wanted: Wanted): string {
  return JSON.stringify(wanted);
}
