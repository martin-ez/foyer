import type { ChangeValue, MemberColour } from "@foyer/shared/documents";
import { memberColours } from "@foyer/shared/documents";
import type { Pen } from "../design/colours";
import { afterMoves } from "../design/stillness";
import { Connection } from "../frame/connection";
import { messages } from "../frame/messages";
import { Store } from "../frame/store";
import { foresee } from "../sync/foresee";
import type { RefusedChange } from "../sync/outbox";
import type { Rows } from "../sync/rows";
import type { Sync, SyncState } from "../sync/sync";
import { HouseholdView } from "./view";

/** The household as the pages show it, in step with `sync`. What the person does shows at once, and
 *  what comes from elsewhere waits for a move that's running, which it would make stutter. */
export class Household {
  readonly view: Store<HouseholdView>;
  /** Who else is writing where, by the line's or the item's id. */
  readonly writers = new Store<SyncState["writers"]>(new Map());
  readonly connection: Connection;
  /** Whether pages can show: what the device keeps is read, or on its first time, the household has
   *  sent everything or can't be reached. */
  readonly ready = new Store(false);
  /** Whether a page this device doesn't know isn't there, as far as it can tell. */
  readonly complete = new Store(false);
  /** Signs out, which loses what waits to be sent. */
  readonly signOut: () => void;
  /** The pages opened since the app was, the last one first. */
  readonly opened: string[] = [];
  readonly #sync: Sync;
  readonly #gone = new Map<string, string>();
  #draft: { changes: readonly ChangeValue[]; at: number } | null = null;
  #acts = 0;
  #dropWait = () => {};
  #shown: { rows: Rows; draft: unknown } | null = null;

  constructor(sync: Sync, signOut: () => void) {
    this.#sync = sync;
    this.signOut = signOut;
    this.connection = new Connection(() => sync.tryNow());
    this.view = new Store(new HouseholdView(sync.state.rows));
    this.#show();
  }

  /** The member using this device. */
  get memberId(): string {
    return this.#sync.memberId;
  }

  /** Follows the household until the function it gives is called. */
  follow(): () => void {
    this.#show();
    const stop = this.#sync.subscribe(() => {
      this.#dropWait();
      if (this.#acts > 0) this.#show();
      else this.#dropWait = afterMoves(() => this.#show());
    });
    return () => {
      stop();
      this.#dropWait();
    };
  }

  /** Runs something the person does, whose changes show at once. */
  act<Result>(work: () => Result): Result {
    this.#acts += 1;
    try {
      return work();
    } finally {
      this.#acts -= 1;
    }
  }

  /** Makes the changes one thing the person did takes, all or none. When they need a connection
   *  that isn't there, it says so and gives false. */
  make(...changes: ChangeValue[]): boolean {
    if (changes.length === 0) return true;
    const made = this.act(() => this.#sync.make(...changes));
    if (!made) messages.say(offlineWords);
    return made;
  }

  /** Shows changes nobody has made yet, only here, or none any more for null. */
  setDraft(changes: readonly ChangeValue[] | null) {
    this.#draft = changes && { changes, at: Date.now() };
    this.#show();
  }

  /** The colour of a member's pen. */
  penOf(memberId: string): Pen {
    const colour = this.view.get().rows.member.get(memberId)?.colour ?? "";
    return isMemberColour(colour) ? colour : "blue";
  }

  /** The name a member goes by. */
  nameOf(memberId: string): string {
    return this.view.get().rows.member.get(memberId)?.name.split(" ")[0] || "Someone";
  }

  /** Notes that something is gone, with the member who deleted it, or none for something that moved
   *  out of this member's sight. */
  noteGone = (id: string, memberId: string) => {
    this.#gone.set(id, memberId);
  };

  /** Who took an item away: the member who deleted it, or none when it moved out of this member's
   *  sight. Null for one this device didn't see go. */
  goneBy(id: string): string | null {
    return this.#gone.get(id) ?? null;
  }

  /** Says why the household refused a change. */
  sayRefused = ({ why }: RefusedChange) => {
    messages.say(why);
  };

  #show() {
    const { rows, loaded, complete, connection, writers, waiting } = this.#sync.state;
    const draft = this.#draft;
    if (this.#shown?.rows !== rows || this.#shown.draft !== draft) {
      this.#shown = { rows, draft };
      const drafted = draft?.changes.map((change) => ({ change, at: draft.at })) ?? [];
      const shown = foresee(rows, drafted, this.memberId);
      this.view.set(new HouseholdView(shown, this.view.get()));
    }
    this.connection.take(connection, waiting);
    this.writers.set(writers);
    if (!loaded) return;
    if (complete || !this.connection.online.get()) this.complete.set(true);
    if (this.complete.get() || rows.item.size > 0) this.ready.set(true);
  }
}

/** What's said when words that are already there can't change. */
export const offlineWords =
  "You’re offline. You can add lines, but not change the words already here";

function isMemberColour(colour: string): colour is MemberColour {
  return (memberColours as readonly string[]).includes(colour);
}
