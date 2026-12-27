import type { PaintValue } from "@foyer/shared";
import type { SkPicture } from "@shopify/react-native-skia";
import type { Painting } from "./composition";
import { curveAt } from "./curve";
import type { PaintedSize } from "./paint-order";
import { movesAreInstant } from "./reduced-motion";
import { type PaintedAs, skiaPainter } from "./skia-painter";
import { whenStill } from "./stillness";
import { paces } from "./tokens";
import type { Trim } from "./trim";

/** A painting to show, mixed as `mix` says, or what its `trim` leaves of it. Its paint soaks in as
 *  `soaks` turns true. */
export type ToHang = {
  painting: Painting;
  mix: PaintValue;
  size: PaintedSize;
  soaks: boolean;
  trim?: Trim | undefined;
};

type Soaking = { since: number; before: (ToHang & { soaked: number }) | null };

/** Shows one painting after the other on a view, with `show`. The paint soaks in when a painting is
 *  shuffled, or as its `soaks` turns true. What stays is shown once more when nothing moves, since a
 *  view of Skia's misses a picture that comes while it draws. */
export class HungPainting {
  readonly #show: (picture: SkPicture | null) => void;
  #hung: ToHang | null = null;
  #soaking: Soaking | null = null;
  #next = 0;
  #dropAgain = () => {};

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

  /** Shows nothing more. */
  takeDown(): void {
    cancelAnimationFrame(this.#next);
    this.#dropAgain();
  }

  #draw = () => {
    this.takeDown();
    if (!this.#hung) return this.#stay(null);
    const soaked = this.#soaked();
    if (soaked === 1) this.#soaking = null;
    const before = this.#soaking?.before;
    const opacity = 1 - 2 * soaked;
    const over = before && opacity > 0 ? painted(before, { soaked: before.soaked, opacity }) : null;
    const picture = painted(this.#hung, over ? { soaked, over } : { soaked });
    if (!this.#soaking) return this.#stay(picture);
    this.#show(picture);
    this.#next = requestAnimationFrame(this.#draw);
  };

  #stay(picture: SkPicture | null) {
    this.#show(picture);
    this.#dropAgain = whenStill(() => this.#show(picture));
  }

  #soaked(): number {
    if (!this.#soaking) return 1;
    const share = (performance.now() - this.#soaking.since) / paces.soak.duration;
    return share < 1 ? curveAt(paces.soak.curve, share) : 1;
  }
}

function painted({ painting, mix, size, trim }: ToHang, how: PaintedAs): SkPicture {
  return skiaPainter().paint(painting, mix, size, { ...how, trim });
}

function placeOf({ painting, size }: ToHang): string {
  return JSON.stringify([painting, size]);
}
