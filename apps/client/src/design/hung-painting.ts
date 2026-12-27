import type { PaintValue } from "@foyer/shared";
import type { SkPicture } from "@shopify/react-native-skia";
import type { Painting } from "./composition";
import { curveAt } from "./curve";
import type { PaintedSize } from "./paint-order";
import { movesAreInstant } from "./reduced-motion";
import { type PaintedAs, skiaPainter } from "./skia-painter";
import { paces } from "./tokens";

/** A painting to show, mixed as `mix` says. Its paint soaks in as `soaks` turns true. */
export type ToHang = { painting: Painting; mix: PaintValue; size: PaintedSize; soaks: boolean };

type Soaking = { since: number; before: (ToHang & { soaked: number }) | null };

/** Shows one painting after the other on a view, with `show`. The paint soaks in when a painting is
 *  shuffled, or as its `soaks` turns true. */
export class HungPainting {
  readonly #show: (picture: SkPicture | null) => void;
  #hung: ToHang | null = null;
  #soaking: Soaking | null = null;
  #next = 0;

  constructor(show: (picture: SkPicture | null) => void) {
    this.#show = show;
  }

  /** Shows `wanted` in place of what it showed, or nothing. Paint that's soaking in goes on to. */
  hang(wanted: ToHang | null): void {
    const was = this.#hung;
    const soaked = this.#soaked();
    this.#hung = wanted;
    if (!wanted || !was || placeOf(was) !== placeOf(wanted)) {
      this.#soaking = null;
    } else if (!movesAreInstant()) {
      const since = performance.now();
      if (was.mix.shuffle !== wanted.mix.shuffle)
        this.#soaking = { since, before: { ...was, soaked } };
      else if (wanted.soaks && !was.soaks) this.#soaking = { since, before: null };
    }
    this.#draw();
  }

  /** Lets no more paint soak in. */
  takeDown(): void {
    cancelAnimationFrame(this.#next);
  }

  #draw = () => {
    cancelAnimationFrame(this.#next);
    if (!this.#hung) return this.#show(null);
    const soaked = this.#soaked();
    if (soaked === 1) this.#soaking = null;
    const before = this.#soaking?.before;
    const opacity = 1 - 2 * soaked;
    const over = before && opacity > 0 ? painted(before, { soaked: before.soaked, opacity }) : null;
    this.#show(painted(this.#hung, over ? { soaked, over } : { soaked }));
    if (this.#soaking) this.#next = requestAnimationFrame(this.#draw);
  };

  #soaked(): number {
    if (!this.#soaking) return 1;
    const share = (performance.now() - this.#soaking.since) / paces.soak.duration;
    return share < 1 ? curveAt(paces.soak.curve, share) : 1;
  }
}

function painted({ painting, mix, size }: ToHang, how: PaintedAs): SkPicture {
  return skiaPainter().paint(painting, mix, size, how);
}

function placeOf({ painting, size }: ToHang): string {
  return JSON.stringify([painting, size]);
}
