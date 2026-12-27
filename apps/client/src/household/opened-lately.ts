import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import type { Kept } from "../frame/browser";
import type { HouseholdView } from "./view";

/** The pages someone opened lately on this device, the last one first. */
export class OpenedLately {
  readonly #kept: Kept<string[]>;
  #ids: string[];

  constructor(kept: Kept<string[]>) {
    this.#kept = kept;
    const ids: unknown = kept.read();
    this.#ids = Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  }

  /** Notes that a page was opened. */
  note(id: string) {
    if (this.#ids[0] === id) return;
    this.#write([id, ...this.#ids.filter((each) => each !== id)].slice(0, mostKept));
  }

  /** Forgets them all, as when someone signs out. */
  forget() {
    this.#write([]);
  }

  /** Those someone can go back to, without what the menu always shows, what's archived or a habit
   *  they deleted. */
  in(view: HouseholdView): string[] {
    const isThere = (id: string) => {
      const way = view.wayTo(id);
      const { kind, archived } = view.item(way?.[0] ?? "")?.space ?? {};
      const isInMenu = way?.length === 1 && kind !== SpaceKind.ORDINARY;
      const isDeleted = view.item(id)?.habit?.endedAt !== undefined;
      return way !== null && !archived && !isInMenu && !isDeleted;
    };
    return this.#ids.filter(isThere).slice(0, mostShown);
  }

  #write(ids: string[]) {
    this.#ids = ids;
    this.#kept.write(ids);
  }
}

const mostKept = 8;
const mostShown = 5;
