import { newId, type PictureFile, picturePath } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { messages, named } from "../frame/messages";
import { holdReload } from "../frame/reloading";
import { Store } from "../frame/store";
import type { Household } from "../household/household";
import type { At, Editor } from "../writing/editor";
import type { Spot } from "../writing/spot";
import type { Done } from "../writing/undo";
import { ComingPhotos } from "./coming-photos";
import type { Photo, Photos, PickedFile } from "./photos";

/** The addresses a picture's files show from. */
export type Addresses = Record<PictureFile, string>;

const longestAtHand = 500;

/** The pictures on the pages: adding them, showing those that are only on this device, and opening
 *  one to see it large. */
export class Pictures {
  /** The line of the picture that's opened large. */
  readonly opened = new Store<At | null>(null);
  /** Where the pictures added on this device show from, by picture id. */
  readonly added = new Store<ReadonlyMap<string, Addresses>>(new Map());
  /** The photos someone picked that aren't on their page yet. */
  readonly coming = new ComingPhotos();
  readonly #household: Household;
  readonly #editor: Editor;
  readonly #photos: Photos;
  readonly #asked = new Set<string>();

  constructor(household: Household, editor: Editor, photos: Photos) {
    this.#household = household;
    this.#editor = editor;
    this.#photos = photos;
  }

  /** What it says where a photo will be, while that takes long to come. */
  get comingWords(): string {
    return this.#photos.comingWords;
  }

  /** Follows the household until the function it gives is called. */
  follow(): () => void {
    this.#showUnsent();
    const stops = [
      this.#household.pictures.follow(() => this.#showUnsent()),
      this.#household.view.follow(() => {
        const opened = this.opened.get();
        if (opened && !this.#household.view.get().rows.line.has(opened.id)) this.close();
      }),
    ];
    return () => {
      for (const stop of stops) stop();
      for (const { picture, thumbnail } of this.added.get().values()) {
        this.#photos.hide(picture);
        this.#photos.hide(thumbnail);
      }
      this.#asked.clear();
      this.added.set(new Map());
    };
  }

  /** Where a picture's files show from, or null while this device is still reading them. */
  addressesOf(pictureId: string): Addresses | null {
    const added = this.added.get().get(pictureId);
    if (added) return added;
    if (this.#household.pictures.get().has(pictureId)) return null;
    return {
      picture: picturePath(pictureId, "picture"),
      thumbnail: picturePath(pictureId, "thumbnail"),
    };
  }

  /** Lets someone pick pictures, which go where they are now. */
  async pick() {
    const spot = this.#editor.spot();
    if (spot) await this.add(spot, await this.#photos.pick());
  }

  /** Adds the pictures in some files, each as soon as it's ready, and says which can't be added. The
   *  page shows where those that take long will be. The caret goes to the caption of one that's added
   *  alone, unless someone is typing by then. */
  async add(spot: Spot, files: readonly PickedFile[]) {
    const coming = this.coming.start(spot, files.length);
    const letReload = holdReload();
    try {
      await this.#addAll(coming, spot, files);
    } finally {
      letReload();
      this.coming.end(coming);
      this.#editor.photosCame(spot.parentId);
    }
  }

  async #addAll(coming: string, spot: Spot, files: readonly PickedFile[]) {
    const lines: string[] = [];
    const wrong: string[] = [];
    const inCloud: string[] = [];
    const pageless: string[] = [];
    let done: Done | null = null;
    for (const [index, file] of files.entries()) {
      const photo = await this.#prepare(coming, file);
      this.coming.next(coming);
      if (!this.#household.view.get().item(spot.parentId)) {
        pageless.push(...files.slice(index).map(({ name }) => name));
        break;
      }
      if (photo === null || photo === "inCloud") {
        (photo ? inCloud : wrong).push(file.name);
        continue;
      }
      const { picture, thumbnail, width, height } = photo;
      const added = { pictureId: newId(), picture, thumbnail };
      this.#show(added.pictureId, added);
      const at = this.coming.spotOf(coming) ?? spot;
      const made = this.#editor.addPicture(at, added, { width, height }, done);
      if (!made) break;
      this.coming.landed(coming, made.id);
      lines.push(made.id);
      done = made.done;
    }
    const [id] = lines;
    if (id && lines.length === 1) {
      this.#editor.writeCaption({ paper: spot.paper, id, parentId: spot.parentId, isTitle: false });
    }
    const why = [whyWrong(wrong), whyInCloud(inCloud), whyPageless(pageless)].filter(Boolean);
    if (why.length > 0) messages.say(why.join(". "));
  }

  /** Opens a picture to see it large. */
  open({ paper, id, parentId }: At) {
    this.#editor.stop();
    messages.shown.set(null);
    this.opened.set({ paper, id, parentId, isTitle: false });
  }

  /** Puts the opened picture back. */
  close() {
    this.opened.set(null);
  }

  /** Shows the picture after the opened one, or before it, of those in the same document. */
  turn(by: 1 | -1) {
    const opened = this.opened.get();
    if (!opened) return;
    const pictures = this.#household.view
      .get()
      .rowsIn(opened.parentId)
      .filter((row) => row.is === "line" && row.line.kind === LineKind.PICTURE);
    const next = pictures[pictures.findIndex(({ id }) => id === opened.id) + by];
    if (next) this.opened.set({ ...opened, id: next.id });
  }

  /** Puts the opened picture back and starts typing in its caption. */
  writeCaption() {
    const opened = this.opened.get();
    this.close();
    if (opened) this.#editor.writeCaption(opened);
  }

  /** Deletes the opened picture. */
  delete() {
    const opened = this.opened.get();
    this.close();
    if (opened) this.#editor.moves.delete([opened.id]);
  }

  async #prepare(coming: string, file: PickedFile): Promise<Photo | "inCloud" | null> {
    const late = setTimeout(() => this.coming.show(coming), longestAtHand);
    try {
      return await this.#photos.prepare(file);
    } finally {
      clearTimeout(late);
    }
  }

  #show(pictureId: string, files: Record<PictureFile, Uint8Array>) {
    const addresses = {
      picture: this.#photos.show(files.picture),
      thumbnail: this.#photos.show(files.thumbnail),
    };
    this.#asked.add(pictureId);
    this.added.set(new Map([...this.added.get(), [pictureId, addresses]]));
  }

  #showUnsent() {
    for (const pictureId of this.#household.pictures.get().keys()) {
      if (this.#asked.has(pictureId)) continue;
      this.#asked.add(pictureId);
      this.#household.pictureFiles(pictureId).then((files) => {
        if (files && this.#asked.has(pictureId)) this.#show(pictureId, files);
      });
    }
  }
}

function whyWrong(names: readonly string[]): string {
  if (names.length === 0) return "";
  const why =
    names.length === 1 ? "It’s too big, or not a picture" : "They’re too big, or not pictures";
  return `${allNamed(names)} can’t be added. ${why}`;
}

function whyInCloud(names: readonly string[]): string {
  if (names.length === 0) return "";
  const they = names.length === 1 ? "it’s" : "they’re";
  return `${allNamed(names)} can’t be added now, because ${they} still in iCloud. Try again once you’re online`;
}

function whyPageless(names: readonly string[]): string {
  if (names.length === 0) return "";
  const why = names.length === 1 ? "wasn’t added, because its" : "weren’t added, because their";
  return `${allNamed(names)} ${why} page is gone`;
}

function allNamed([first = "", second, ...others]: readonly string[]): string {
  if (second === undefined) return named(first);
  return `${named(first)} and ${others.length === 0 ? named(second) : `${others.length + 1} others`}`;
}
