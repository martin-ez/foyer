import type { ImageFileKind } from "@foyer/shared";
import type { HouseholdDatabase } from "./household-database";
import type { KeptPictures } from "./household-sync";

/** Where the iPad keeps pictures' files: the part of its `HouseholdDatabase` they use. */
export type PictureFileStore = Pick<
  HouseholdDatabase,
  "pictureFile" | "keptPictureFiles" | "keepPictureFile" | "forgetPictureFiles"
>;

/** Fetches a picture's file from the household: null when the household shows the member no such
 *  picture, and throws when it can't be reached. */
export type FetchPictureFile = (imageId: string, kind: ImageFileKind) => Promise<Uint8Array | null>;

const kinds: readonly ImageFileKind[] = ["thumbnail", "picture"];

/** The files of the pictures on the pages the iPad keeps, both of each, kept in its database and
 *  fetched from the household while connected, for the pages to show them offline. */
export class PictureFiles implements KeptPictures {
  readonly #store: PictureFileStore;
  readonly #fetch: FetchPictureFile;
  #wanted = new Map<string, string>();
  #work: Promise<void> = Promise.resolve();
  readonly #fetching = new Map<string, Promise<Uint8Array | null>>();

  constructor(store: PictureFileStore, fetch: FetchPictureFile) {
    this.#store = store;
    this.#fetch = fetch;
  }

  keepOnly(pictures: ReadonlyMap<string, string>, connected: boolean): void {
    this.#wanted = new Map(pictures);
    this.#work = this.#work.then(() => this.#keep(connected)).catch(() => undefined);
  }

  /** Resolves once the files asked for so far are kept or forgotten. */
  settled(): Promise<void> {
    return this.#work;
  }

  /** A picture's file, from the iPad's database, or else fetched from the household and kept if
   *  its page is kept; or null when neither has it, as offline. */
  async read(imageId: string, kind: ImageFileKind): Promise<Uint8Array | null> {
    const kept = await this.#store.pictureFile(imageId, kind);
    if (kept) return kept;
    return this.#fetchOnce(imageId, kind).catch(() => null);
  }

  async #keep(connected: boolean): Promise<void> {
    const kept = await this.#store.keptPictureFiles();
    const unwanted = [...kept.keys()].filter((imageId) => !this.#wanted.has(imageId));
    if (unwanted.length > 0) this.#store.forgetPictureFiles(unwanted);
    if (!connected) return;
    for (const [imageId] of this.#wanted) {
      for (const kind of kinds) {
        if (kept.get(imageId)?.has(kind)) continue;
        if (!this.#wanted.has(imageId)) break;
        const file = await this.#fetchOnce(imageId, kind).catch(() => undefined);
        if (file === undefined) return;
        if (file === null) break;
      }
    }
  }

  #fetchOnce(imageId: string, kind: ImageFileKind): Promise<Uint8Array | null> {
    const key = `${imageId} ${kind}`;
    const fetching = this.#fetching.get(key);
    if (fetching) return fetching;
    const fetched = this.#fetch(imageId, kind).then((file) => {
      const pageId = this.#wanted.get(imageId);
      if (file && pageId !== undefined) this.#store.keepPictureFile(imageId, kind, pageId, file);
      return file;
    });
    this.#fetching.set(key, fetched);
    const done = () => this.#fetching.delete(key);
    fetched.then(done, done);
    return fetched;
  }
}
