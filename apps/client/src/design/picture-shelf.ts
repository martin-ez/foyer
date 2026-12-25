type Kept = { width: number; height: number };

const bytesPerPixel = 4;

/** Keeps pictures that aren't shown, up to a number of bytes, and lets go of the ones used longest
 *  ago first. */
export class PictureShelf<Picture extends Kept> {
  readonly #most: number;
  readonly #kept = new Map<string, Picture>();
  #bytes = 0;

  constructor(most: number) {
    this.#most = most;
  }

  has(key: string): boolean {
    return this.#kept.has(key);
  }

  /** Whether a picture this large fits without letting go of another. */
  hasRoomFor(size: Kept): boolean {
    return this.#bytes + bytesOf(size) <= this.#most;
  }

  /** Keeps `picture`, whose memory goes when its place is needed, so nothing else may use it. */
  keep(key: string, picture: Picture): void {
    const same = this.#kept.get(key);
    if (same && same !== picture) this.#letGo(key, same);
    this.#kept.delete(key);
    if (!same || same !== picture) this.#bytes += bytesOf(picture);
    this.#kept.set(key, picture);
    for (const [oldest, kept] of this.#kept) {
      if (this.#bytes <= this.#most) return;
      this.#letGo(oldest, kept);
    }
  }

  /** The picture kept under `key`, to copy from, which stays. */
  look(key: string): Picture | undefined {
    const kept = this.#kept.get(key);
    if (!kept) return undefined;
    this.#kept.delete(key);
    this.#kept.set(key, kept);
    return kept;
  }

  /** Gives `picture` back to whoever kept it, with what's on it. */
  giveBack(picture: Picture): void {
    for (const [key, kept] of this.#kept) {
      if (kept !== picture) continue;
      this.#kept.delete(key);
      this.#bytes -= bytesOf(kept);
    }
  }

  #letGo(key: string, picture: Picture): void {
    this.#kept.delete(key);
    this.#bytes -= bytesOf(picture);
    picture.width = 0;
    picture.height = 0;
  }
}

function bytesOf({ width, height }: Kept): number {
  return width * height * bytesPerPixel;
}
