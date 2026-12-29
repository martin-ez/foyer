import type { RowParts } from "./parts";

type Rows = Map<string, RowParts>;

/** The rows on a part of a page, which are among those of the page only while it's in sight. */
export class RowsInSight extends Map<string, RowParts> {
  #page: Rows | null = null;

  override set(key: string, row: RowParts): this {
    this.#page?.set(key, row);
    return super.set(key, row);
  }

  override delete(key: string): boolean {
    this.#leave(key);
    return super.delete(key);
  }

  /** Has them be among those of `page`, until what it gives is called. */
  showOn(page: Rows): () => void {
    this.#page = page;
    for (const [key, row] of this) page.set(key, row);
    return () => {
      for (const key of this.keys()) this.#leave(key);
      this.#page = null;
    };
  }

  #leave(key: string) {
    if (this.#page && this.#page.get(key) === this.get(key)) this.#page.delete(key);
  }
}
