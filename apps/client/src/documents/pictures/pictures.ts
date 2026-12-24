import { newId, type PictureFile, picturePath } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { messages, named } from "../frame/messages";
import { Store } from "../frame/store";
import type { Household } from "../household/household";
import type { At, Editor, Spot } from "../writing/editor";
import type { Done } from "../writing/undo";
import type { Photos, PickedFile } from "./photos";

/** The addresses a picture's files show from. */
export type Addresses = Record<PictureFile, string>;

/** The pictures on the pages: adding them, showing those that are only on this device, and opening
 *  one to see it large. */
export class Pictures {
  /** The line of the picture that's opened large. */
  readonly opened = new Store<At | null>(null);
  /** Where the pictures added on this device show from, by picture id. */
  readonly added = new Store<ReadonlyMap<string, Addresses>>(new Map());
  readonly #household: Household;
  readonly #editor: Editor;
  readonly #photos: Photos;
  readonly #asked = new Set<string>();

  constructor(household: Household, editor: Editor, photos: Photos) {
    this.#household = household;
    this.#editor = editor;
    this.#photos = photos;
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

  /** Adds the pictures in some files, each as soon as it's ready, and says which of them can't be
   *  added. The caret goes to the caption of one that's added alone. */
  async add(spot: Spot, files: readonly PickedFile[]) {
    const lines: string[] = [];
    const wrong: string[] = [];
    let done: Done | null = null;
    for (const file of files) {
      const photo = await this.#photos.prepare(file);
      if (!photo) {
        wrong.push(file.name);
        continue;
      }
      const { picture, thumbnail, width, height } = photo;
      const added = { pictureId: newId(), picture, thumbnail };
      this.#show(added.pictureId, added);
      const at: Spot = { ...spot, rowId: lines.at(-1) ?? spot.rowId };
      const made = this.#editor.addPicture(at, added, { width, height }, done);
      if (!made) break;
      lines.push(made.id);
      done = made.done;
    }
    const [id] = lines;
    if (id && lines.length === 1) {
      this.#editor.writeCaption({ paper: spot.paper, id, parentId: spot.parentId, isTitle: false });
    }
    if (wrong.length > 0) messages.say(whyNot(wrong));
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

function whyNot([first = "", second, ...others]: string[]): string {
  if (second === undefined) return `${named(first)} can’t be added. It’s too big, or not a picture`;
  const rest = others.length === 0 ? named(second) : `${others.length + 1} others`;
  return `${named(first)} and ${rest} can’t be added. They’re too big, or not pictures`;
}
