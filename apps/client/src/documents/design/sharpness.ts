const least = 0.18;
const steps = [1, 0.7, 0.5, 0.35, 0.25, least];
const slowly = 0.3;

/** Finds how sharp paint can be for it to be done in time, from how long painting took before. A
 *  slow device keeps up by painting less sharply while something moves. */
export class Sharpness {
  #took = 0;
  #pixels = 1;

  /** The share of the screen's sharpness, each way, at which painting `pixels` of it takes no more
   *  than `most` milliseconds, as far as is known, or the least there is. */
  within(most: number, pixels: number): number {
    const share = Math.sqrt(most / ((this.#took / this.#pixels) * pixels));
    return steps.find((step) => step <= share) ?? least;
  }

  /** Takes into account that painting `pixels` took `took` milliseconds. A faster time counts at
   *  once and a slower one little by little, since much else can hold a device up. */
  learn(pixels: number, took: number): void {
    const isFaster = this.#took === 0 || took / pixels < this.#took / this.#pixels;
    const weight = isFaster ? 1 : slowly;
    this.#took += (took - this.#took) * weight;
    this.#pixels += (pixels - this.#pixels) * weight;
  }
}
