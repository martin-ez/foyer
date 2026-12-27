import type { PaintValue } from "@foyer/shared";
import { Skia } from "@shopify/react-native-skia";
import { useState } from "react";
import { Dimensions, PixelRatio, View } from "react-native";
import { mainWas, timePaintings, watchMain } from "../../modules/documents";
import { Button } from "../design/button";
import { pigmentOf } from "../design/colours";
import type { Painting } from "../design/composition";
import { stylesFrom } from "../design/design";
import { drawGrainWithSkia } from "../design/grain";
import { paintedBy, skia, skiaOpened } from "../design/paint-trial";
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
  const turn = async () => {
    if (by === "Skia") return paintedBy.set("Swift");
    const first = await firstOfSkia();
    if (first) setFound([first]);
  };
  const measure = async () => {
    setFound(["Measuring, for about 20 seconds…"]);
    const lines = await measureBoth(trying, mix);
    trying.set(null);
    paintedBy.set(by);
    for (const line of lines) console.log(`Paint trial: ${line}`);
    setFound([...lines, "Measured."]);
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
  const lines = [`Screen ${width} × ${height}, ${density} pixels a point`];
  const first = await firstOfSkia();
  if (first) lines.push(first);
  for (const [name, painting, size] of paintings) {
    const { whole, gpu } = await timePaintings(paintingToShow(painting, mix, size, density), often);
    const { whole: skias, asked } = timeSkia(painting, mix, size, density);
    lines.push(`${name}: Swift ${spread(whole)} (GPU ${spread(gpu)})`);
    lines.push(`${name}: Skia ${spread(skias)} (asking ${spread(asked)})`);
  }
  for (const by of ["Swift", "Skia"] as const) {
    paintedBy.set(by);
    await pause(800);
    lines.push(`Slider, ${by}: ${await watched(() => slide(trying, mix))}`);
    trying.set(mix);
    await pause(400);
    const shuffled = () => {
      trying.set({ ...mix, shuffle: mix.shuffle + 1 });
      return pause(1300);
    };
    lines.push(`Soaking in, ${by}: ${await watched(shuffled)}`);
    trying.set(mix);
    await pause(1300);
  }
  return lines;
}

async function firstOfSkia(): Promise<string | null> {
  const isFirst = skiaOpened.code === 0;
  await watchMain();
  skia();
  drawGrainWithSkia();
  paintedBy.set("Skia");
  await pause(1000);
  const { longest } = await mainWas();
  const { code, shaders } = skiaOpened;
  return isFirst
    ? `Skia's first: code ${ms(code)}, shaders ${ms(shaders)}, then held the app ${ms(longest)}`
    : null;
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
  const asked: number[] = [];
  if (!surface) return { whole, asked };
  for (let time = 0; time <= often; time++) {
    const since = performance.now();
    const canvas = surface.getCanvas();
    canvas.save();
    canvas.scale(density, density);
    canvas.drawPicture(skia().skiaPainter().paint(painting, mix, { width, height, density }));
    canvas.restore();
    const until = performance.now();
    surface.flush(true);
    if (time === 0) continue;
    asked.push(until - since);
    whole.push(performance.now() - since);
  }
  surface.dispose();
  return { whole, asked };
}

async function watched(act: () => Promise<number>): Promise<string> {
  await watchMain();
  const asked = await act();
  const { longest, held, watched, frames, shown } = await mainWas();
  const perSecond = (count: number) => Math.round((count * 1000) / watched);
  const paintings = paintedBy.get() === "Swift" ? `, showed ${perSecond(shown)} a second` : "";
  return `asked ${asked}${paintings}, screen drew ${perSecond(frames)} a second, app held ${ms(longest)} at most and ${Math.round((held * 100) / watched)}% of the time`;
}

function slide(trying: Trying, mix: PaintValue): Promise<number> {
  const since = performance.now();
  let asked = 0;
  return new Promise((resolve) => {
    const next = () => {
      const past = performance.now() - since;
      if (past >= sliding) return resolve(asked);
      asked++;
      trying.set({ ...mix, grain: Math.abs(1 - ((past / 500) % 2)) });
      requestAnimationFrame(next);
    };
    next();
  });
}

function pause(duration: number): Promise<number> {
  return new Promise((resolve) => setTimeout(resolve, duration, 1));
}

function spread(times: number[]): string {
  const sorted = [...times].sort((one, other) => one - other);
  const at = (share: number) => ms(sorted[Math.floor(share * (sorted.length - 1))] ?? 0);
  return `${at(0.5)}, slowest tenth ${at(0.9)}`;
}

function ms(time: number): string {
  return `${time.toFixed(1)} ms`;
}

const useStyles = stylesFrom(({ spacing }) => ({
  trial: { alignItems: "flex-start", gap: spacing.close, padding: spacing.page },
}));
