import { type Colours, type Hue, pigmentOf } from "./colours";
import { channelsOf, contrast, type Rgb } from "./hues";
import { thicknessOf } from "./paint-order";
import { watercolour } from "./tokens";

const { contrast: easyToRead, deepest } = watercolour.underWords;
const step = 0.01;

/** The strongest that paint of `hue` can be, from 0 to 1, for ink to stay easy to read where it's about
 *  its deepest, reckoned as `settle` in the shaders has it, but for the grain. Deep pigments are held
 *  back the most in the light, and pale ones in the dark. */
export function strongestUnderWords(
  hue: Hue,
  { colours, dark }: { colours: Pick<Colours, "ink" | "paper">; dark: boolean },
): number {
  const ink = channelsOf(colours.ink);
  const paper = channelsOf(colours.paper);
  const pigment = channelsOf(pigmentOf(hue));
  let strongest = 1;
  while (
    strongest > step &&
    contrast(ink, deepestOf(pigment, strongest, { paper, dark })) < easyToRead
  ) {
    strongest -= step;
  }
  return strongest;
}

function deepestOf(
  [red, green, blue]: Rgb,
  strength: number,
  { paper, dark }: { paper: Rgb; dark: boolean },
): Rgb {
  const thick = deepest * thicknessOf(strength);
  const passes = (channel: number) => Math.exp(-thick * (1 - channel));
  const light: Rgb = [passes(red), passes(green), passes(blue)];
  if (!dark) return [light[0] * paper[0], light[1] * paper[1], light[2] * paper[2]];
  const covers = 1 - Math.min(...light);
  const alpha = Math.min(1, 1.3 * covers);
  const over = (at: 0 | 1 | 2) =>
    alpha * (1 - (1 - light[at]) / (2 * covers)) + (1 - alpha) * paper[at];
  return [over(0), over(1), over(2)];
}
