import type { PaintValue } from "@foyer/shared";
import { Skia } from "@shopify/react-native-skia";
import { useEffect, useState } from "react";
import { Dimensions, PixelRatio, View } from "react-native";
import { mainWas, timePaintings, watchMain, whenOpened } from "../../modules/documents";
import { Button } from "../design/button";
import { pigmentOf } from "../design/colours";
import type { Painting } from "../design/composition";
import { stylesFrom } from "../design/design";
import { drawGrainWithSkia } from "../design/grain";
import { choosePainter, paintedAtFirst, paintedBy, skia, skiaTook } from "../design/paint-trial";
import { paintingToShow } from "../design/painting-to-show";
import { watercolour } from "../design/tokens";
import { Words } from "../design/words";
import { type Store, useStore } from "../frame/store";
import { useHouseholdsPaint } from "../household/households-paint";

type Trying = Store<PaintValue | null>;

const often = 30;
const sliding = 3000;

/** For a trial alone: says which of the two paints, and measures both. */
export function PaintTrial({ trying }: { trying: Trying }) {
  const by = useStore(paintedBy);
  const mix = useHouseholdsPaint();
  const [found, setFound] = useState<string[]>([]);
  const styles = useStyles();
  useEffect(() => {
    whenOpened().then((opened) =>
      setFound([`Opened with ${paintedAtFirst}, its first painting after ${ms(opened)}`]),
    );
  }, []);
  const turn = async () => {
    if (by === "Skia") return choosePainter("Swift");
    await paintWithSkia();
    choosePainter("Skia");
    setFound(firstOfSkia());
  };
  const measure = async () => {
    setFound(["Measuring, for about 20 seconds…"]);
    const lines = await measureBoth(trying, mix);
    trying.set(null);
    paintedBy.set(by);
    for (const line of lines) console.log(`Paint trial: ${line}`);
    setFound(["Measured.", ...lines]);
  };
  return (
    <View style={styles.trial}>
      <Button title={`Painted by ${by}`} onPress={turn} />
      <Button title="Measure both" onPress={measure} />
      {found.map((line) => (
        <Words key={line} kind="text">
          {line}
        </Words>
      ))}
    </View>
  );
}

async function measureBoth(trying: Trying, mix: PaintValue): Promise<string[]> {
  const { width, height } = Dimensions.get("window");
  const density = PixelRatio.get();
  const of = { seed: "xmas", colour: pigmentOf("today"), dark: false };
  const paintings: [string, Painting, { width: number; height: number }][] = [
    ["Top of a place", { ...of, look: "drops" }, { width, height: watercolour.band.height }],
    ["Sign-in page", { ...of, look: "blooms" }, { width, height: height * 0.48 }],
    ["Dab", { ...of, dab: watercolour.open }, watercolour.dab],
  ];
  await paintWithSkia();
  const lines = [`${width} × ${height} at ${density}, usual and slowest tenth:`];
  for (const [name, painting, size] of paintings) {
    const { whole } = await timePaintings(paintingToShow(painting, mix, size, density), often);
    const skias = timeSkia(painting, mix, size, density);
    lines.push(`${name}: Swift ${spread(whole)}, Skia ${spread(skias)}`);
  }
  for (const by of ["Swift", "Skia"] as const) {
    paintedBy.set(by);
    await pause(800);
    lines.push(`Sliding, ${by}: ${await watched(() => slide(trying, mix))}`);
    trying.set(mix);
    await pause(400);
    const shuffled = () => {
      trying.set({ ...mix, shuffle: mix.shuffle + 1 });
      return pause(1100);
    };
    lines.push(`Soaking, ${by}: ${await watched(shuffled)}`);
    trying.set(mix);
    await pause(1300);
  }
  return [...lines, ...firstOfSkia()];
}

async function paintWithSkia(): Promise<void> {
  const isFirst = skiaTook.code === 0;
  await watchMain();
  skia();
  drawGrainWithSkia();
  paintedBy.set("Skia");
  await pause(1000);
  const { longest } = await mainWas();
  if (isFirst) skiaTook.held = longest;
}

function firstOfSkia(): string[] {
  const { code, shaders, held } = skiaTook;
  const after = held === 0 ? "as Foyer opened" : `then held ${ms(held)}`;
  return [`Skia's first: code ${ms(code)}, shaders ${ms(shaders)}, ${after}`];
}

function timeSkia(
  painting: Painting,
  mix: PaintValue,
  points: { width: number; height: number },
  density: number,
) {
  const width = Math.ceil(points.width * density);
  const height = Math.ceil(points.height * density);
  const surface = Skia.Surface.MakeOffscreen(width, height);
  const whole: number[] = [];
  if (!surface) return whole;
  for (let time = 0; time <= often; time++) {
    const since = performance.now();
    const canvas = surface.getCanvas();
    canvas.save();
    canvas.scale(density, density);
    canvas.drawPicture(skia().skiaPainter().paint(painting, mix, { width, height, density }));
    canvas.restore();
    surface.flush(true);
    if (time > 0) whole.push(performance.now() - since);
  }
  surface.dispose();
  return whole;
}

async function watched(act: () => Promise<void>): Promise<string> {
  const before = skiaTook.shown;
  await watchMain();
  await act();
  const { longest, held, watched, frames, shown } = await mainWas();
  const perSecond = (count: number) => Math.round((count * 1000) / watched);
  const paintings = paintedBy.get() === "Swift" ? shown : skiaTook.shown - before;
  const share = Math.round((held * 100) / watched);
  return `${perSecond(paintings)} paintings and ${perSecond(frames)} frames a second, held ${ms(longest)} at most, ${share}% in all`;
}

function slide(trying: Trying, mix: PaintValue): Promise<void> {
  const since = performance.now();
  return new Promise((resolve) => {
    const next = () => {
      const past = performance.now() - since;
      if (past >= sliding) return resolve();
      trying.set({ ...mix, grain: Math.abs(1 - ((past / 500) % 2)) });
      requestAnimationFrame(next);
    };
    next();
  });
}

function pause(duration: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, duration));
}

function spread(times: number[]): string {
  const sorted = [...times].sort((one, other) => one - other);
  const at = (share: number) => ms(sorted[Math.floor(share * (sorted.length - 1))] ?? 0);
  return `${at(0.5)} and ${at(0.9)}`;
}

function ms(time: number): string {
  return `${time.toFixed(1)} ms`;
}

const useStyles = stylesFrom(({ spacing }) => ({
  trial: { alignItems: "flex-start", gap: spacing.close, padding: spacing.page },
}));
