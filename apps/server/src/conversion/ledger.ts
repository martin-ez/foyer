/** What a thing in today's store was. */
export type Was =
  | "member"
  | "space"
  | "task"
  | "event"
  | "note"
  | "budget item"
  | "line"
  | "text"
  | "description"
  | "sticker"
  | "picture"
  | "picture file"
  | "tick"
  | "ink"
  | "debt statement"
  | "draft"
  | "draft change"
  | "earlier plan"
  | "other calendar";

/** What became of one thing in today's store: moved, folded into another, left out, or undecided
 *  until the owner answers. `into` is where it is in the new store, for the first two. */
export type Entry = {
  was: Was;
  id: string;
  /** The space of today's it was in, whose members can read about it, or empty for nobody's. */
  spaceId: string;
} & (
  | { fate: "moved" | "folded"; into: string; why?: string }
  | { fate: "left out" | "undecided"; why: string }
);

/** Something the owner should look at before the switch, about something in a space of today's. */
export type Notice = {
  kind: NoticeKind;
  spaceId: string;
  /** Its words in today's store, such as its title. */
  words: string;
  detail?: string;
  /** The item in the new store it's about, or for a hidden note, its drawing. */
  id: string;
};

export type NoticeKind =
  | "hidden note"
  | "series apart"
  | "calendar page"
  | "old description"
  | "nested lists"
  | "budget heading"
  | "missing picture"
  | "other calendar";

/** Everything that became of today's things, in the order they were converted. */
export class Ledger {
  readonly entries: Entry[] = [];
  readonly notices: Notice[] = [];

  /** Notes that something is in the new store, as itself or, with `why`, changed. */
  moved(was: Was, id: string, spaceId: string, into = id, why?: string): void {
    this.entries.push({ was, id, spaceId, fate: "moved", into, ...(why ? { why } : {}) });
  }

  /** Notes that something is now part of something else. */
  folded(was: Was, id: string, spaceId: string, into: string, why: string): void {
    this.entries.push({ was, id, spaceId, fate: "folded", into, why });
  }

  /** Notes that something isn't in the new store. */
  leftOut(was: Was, id: string, spaceId: string, why: string): void {
    this.entries.push({ was, id, spaceId, fate: "left out", why });
  }

  /** Notes that something waits for the owner to say where it goes. */
  undecided(was: Was, id: string, spaceId: string, why: string): void {
    this.entries.push({ was, id, spaceId, fate: "undecided", why });
  }

  /** Notes something for the owner to look at. */
  notice(notice: Notice): void {
    this.notices.push(notice);
  }
}
