import { newId } from "@foyer/shared";
import { Store } from "../frame/store";
import type { Spot } from "../writing/spot";

/** Photos someone picked together that aren't on their page yet: where the next of them goes, and an
 *  id for each, in the order they'll be in. */
export type Coming = {
  readonly id: string;
  readonly spot: Spot;
  readonly photos: readonly string[];
  /** Whether they take long enough for the page to show where they'll be. */
  readonly isLate: boolean;
};

/** The photos on their way to the pages, from when someone picks them. Only this device knows of
 *  them, and only while the app is open. */
export class ComingPhotos {
  readonly all = new Store<readonly Coming[]>([]);

  /** Notes that some photos were picked, and gives an id for all of them. */
  start(spot: Spot, count: number): string {
    const id = newId();
    const photos = Array.from({ length: count }, () => newId());
    this.all.set([...this.all.get(), { id, spot, photos, isLate: false }]);
    return id;
  }

  /** Has the page show where these photos will be. */
  show(id: string) {
    this.#change(id, (coming) => ({ ...coming, isLate: true }));
  }

  /** Takes the next of these photos off those to come. */
  next(id: string) {
    this.#change(id, (coming) => ({ ...coming, photos: coming.photos.slice(1) }));
  }

  /** Where the next of these photos goes. */
  spotOf(id: string): Spot | null {
    return this.all.get().find((coming) => coming.id === id)?.spot ?? null;
  }

  /** Whether any photo is on its way to this document. */
  areFor(parentId: string): boolean {
    return this.all.get().some(({ spot }) => spot.parentId === parentId);
  }

  /** Notes the line a photo is on now. The next one goes after it, and so do those picked later for
   *  the same place. */
  landed(id: string, lineId: string) {
    const all = this.all.get();
    const at = all.findIndex((coming) => coming.id === id);
    const landed = all[at]?.spot;
    if (!landed) return;
    const isThere = ({ parentId, rowId }: Spot) =>
      parentId === landed.parentId && rowId === landed.rowId;
    this.all.set(
      all.map((coming, index) =>
        index >= at && isThere(coming.spot)
          ? { ...coming, spot: { ...coming.spot, rowId: lineId } }
          : coming,
      ),
    );
  }

  /** Forgets these photos, once each is on the page or can't be. */
  end(id: string) {
    this.all.set(this.all.get().filter((coming) => coming.id !== id));
  }

  #change(id: string, how: (coming: Coming) => Coming) {
    this.all.set(this.all.get().map((coming) => (coming.id === id ? how(coming) : coming)));
  }
}
