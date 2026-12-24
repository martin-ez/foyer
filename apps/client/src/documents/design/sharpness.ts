const least = 0.18;
const steps = [1, 0.7, 0.5, 0.35, 0.25, least];
const slowly = 0.3;

/** How many milliseconds painting takes: how long it holds up the page, and how long the GPU goes
 *  on with it after that, while the page is free. */
export type PaintingTime = { page: number; gpu: number };

/** Finds how sharp paint can be for it to be done in time, from how long painting took before. A
 *  slow device keeps up by painting less sharply while something moves. */
export class Sharpness {
  readonly #page = new Rate();
  readonly #gpu = new Rate();

  /** The share of the screen's sharpness, each way, at which painting `pixels` of it takes no more
   *  than `most`, as far as is known, or the least there is. */
  within(most: PaintingTime, pixels: number): number {
    const page = most.page / this.#page.of(pixels);
    const gpu = most.gpu / this.#gpu.of(pixels);
    const share = Math.sqrt(Math.min(page, gpu));
    return steps.find((step) => step <= share) ?? least;
  }

  /** Takes into account how long painting `pixels` took. A faster time counts at once and a slower
   *  one little by little, since much else can hold a device up. */
  learn(pixels: number, took: PaintingTime): void {
    this.#page.learn(pixels, took.page);
    this.#gpu.learn(pixels, took.gpu);
  }
}

class Rate {
  #took = 0;
  #pixels = 1;

  of(pixels: number): number {
    return Math.max(Number.MIN_VALUE, (this.#took / this.#pixels) * pixels);
  }

  learn(pixels: number, took: number): void {
    const isFaster = this.#took === 0 || took / pixels < this.#took / this.#pixels;
    const weight = isFaster ? 1 : slowly;
    this.#took += (took - this.#took) * weight;
    this.#pixels += (pixels - this.#pixels) * weight;
  }
}
