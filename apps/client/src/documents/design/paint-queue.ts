/** How a queue paints: `begin` starts a picture, which it goes on with a step at a time until it's
 *  done, and `show` puts it on a canvas. */
export type Paints<Canvas extends object, Wanted, Picture> = {
  begin: (wanted: Wanted) => Iterator<void, Picture>;
  show: (canvas: Canvas, picture: Picture) => void;
};

/** Paints canvases again without holding up the page, for `slice` milliseconds at a time. A canvas
 *  asked for faster than it can be painted skips to the last one asked for, once it has shown the
 *  one it's on. */
export class PaintQueue<Canvas extends object, Wanted, Picture> {
  readonly #paints: Paints<Canvas, Wanted, Picture>;
  readonly #slice: number;
  readonly #waiting = new Map<Canvas, Wanted>();
  #painting: { canvas: Canvas; steps: Iterator<void, Picture> } | null = null;
  #going = false;

  constructor(paints: Paints<Canvas, Wanted, Picture>, slice = 6) {
    this.#paints = paints;
    this.#slice = slice;
  }

  /** Paints `canvas` as `wanted`, in place of what it was waiting for. */
  ask(canvas: Canvas, wanted: Wanted): void {
    this.#waiting.delete(canvas);
    this.#waiting.set(canvas, wanted);
    if (this.#going) return;
    this.#going = true;
    setTimeout(() => this.#go());
  }

  /** Leaves `canvas` as it is, whatever was asked for it. */
  forget(canvas: Canvas): void {
    this.#waiting.delete(canvas);
    if (this.#painting?.canvas === canvas) this.#painting = null;
  }

  #go(): void {
    const until = performance.now() + this.#slice;
    do {
      this.#painting ??= this.#next();
      if (!this.#painting) {
        this.#going = false;
        return;
      }
      const { canvas, steps } = this.#painting;
      const { done, value } = steps.next();
      if (!done) continue;
      this.#painting = null;
      this.#paints.show(canvas, value);
    } while (performance.now() < until);
    setTimeout(() => this.#go());
  }

  #next() {
    for (const [canvas, wanted] of this.#waiting) {
      this.#waiting.delete(canvas);
      return { canvas, steps: this.#paints.begin(wanted) };
    }
    return null;
  }
}
