import { create, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { type ChangeValue, newId } from "@foyer/shared/documents";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { RowSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { HouseholdMessageSchema } from "@foyer/shared/gen/foyer/documents/v1/sync_pb";
import { OpenThings } from "../../src/documents/frame/open-things";
import { Places } from "../../src/documents/frame/places";
import { clock } from "../../src/documents/household/clock";
import { Household } from "../../src/documents/household/household";
import { OpenedLately } from "../../src/documents/household/opened-lately";
import type { HouseholdView } from "../../src/documents/household/view";
import type { Photos } from "../../src/documents/pictures/photos";
import type { SocketEvents } from "../../src/documents/sync/connection";
import { emptyCopy, type KeptRow, memoryStorage } from "../../src/documents/sync/storage";
import { Sync } from "../../src/documents/sync/sync";
import { Editor } from "../../src/documents/writing/editor";
import type { Paper } from "../../src/documents/writing/paper";
import { PretendBrowser } from "./pretend-browser";

/** Tuesday 22 December 2026. */
export const today = "2026-12-22";

/** A row the household sends. */
export type RowOf = NonNullable<MessageInitShape<typeof RowSchema>["row"]>;

const noPhotos: Photos = {
  pick: async () => [],
  prepare: async () => null,
  show: () => "",
  hide: () => {},
};

/** Alex's device, open on a page of a household in dollars, with a pen in every row. What it sends
 *  is never answered, so it shows what the device foresees. */
export class PretendDevice {
  readonly alex = newId();
  readonly marta = newId();
  readonly budget = newId();
  readonly inbox = newId();
  readonly home = newId();
  readonly places: Places;
  readonly household: Household;
  readonly editor: Editor;
  readonly opened = new OpenedLately(new PretendBrowser("/new").load().openedLately);
  readonly #sync: Sync;
  readonly #rows: RowOf[] = [];
  #socket: SocketEvents | null = null;
  #cursor = 1;
  #hasPulled = false;
  #stops: (() => void)[] = [];

  constructor(address: string, currency = "USD") {
    clock.set({ today, timeZone: "Europe/Madrid" });
    const space = (id: string, title: string, kind: SpaceKind, shared = true) =>
      this.#rows.push({
        case: "item",
        value: { id, spaceId: id, title, space: { kind, shared, colour: "sage", showDone: true } },
      });
    this.#rows.push(
      { case: "household", value: { currency } },
      { case: "member", value: { id: this.alex, name: "Alex" } },
      { case: "member", value: { id: this.marta, name: "Marta" } },
    );
    space(this.budget, "", SpaceKind.BUDGET);
    space(this.inbox, "", SpaceKind.INBOX, false);
    space(this.home, "Home", SpaceKind.ORDINARY);
    const kept = this.#rows.map((row, at) => this.#kept(row, at));
    const storage = { ...memoryStorage(), load: async () => this.#copyOf(kept) };
    this.#sync = new Sync({
      memberId: this.alex,
      storage,
      openSocket: (_, events) => {
        this.#socket = events;
        return { send: () => {}, close: () => {} };
      },
      uploadPicture: async () => null,
    });
    this.household = new Household(this.#sync, () => {});
    this.places = new Places(new PretendBrowser(address).load(), new OpenThings(), (id) => [
      { id, way: "place" },
    ]);
    this.editor = new Editor(this.household, this.#sync, this.places, noPhotos);
  }

  /** Reads what the device keeps and connects. */
  async open(): Promise<this> {
    this.#stops = [this.household.follow(), this.editor.follow()];
    await this.#sync.start();
    this.connect();
    return this;
  }

  /** Connects to the household. */
  connect() {
    this.#hasPulled = false;
    this.#socket?.opened();
    this.receive({ case: "welcome", value: { memberId: this.alex, generation: "one" } });
  }

  /** Loses the connection. */
  drop() {
    this.#socket?.closed(1006);
  }

  /** Has the household send a message. */
  receive(message: MessageInitShape<typeof HouseholdMessageSchema>["message"]) {
    const sent = create(HouseholdMessageSchema, { message: message ?? { case: undefined } });
    this.#socket?.received(toBinary(HouseholdMessageSchema, sent));
  }

  /** Has the household send rows: first those the device pulls as it connects, and from then on, what
   *  others change. */
  send(...rows: RowOf[]) {
    const after = BigInt(this.#cursor);
    const sent = rows.map((row) => ({ seq: BigInt(++this.#cursor), row }));
    const changed = { rows: sent, cursor: BigInt(this.#cursor), done: true };
    if (this.#hasPulled) this.receive({ case: "updates", value: { after, changed } });
    else this.receive({ case: "pullReply", value: changed });
    this.#hasPulled = true;
  }

  /** Stops everything. */
  async close(): Promise<void> {
    for (const stop of this.#stops) stop();
    await this.#sync.stop();
  }

  /** The household as the device shows it. */
  get view(): HouseholdView {
    return this.household.view.get();
  }

  /** Makes changes as someone does on this device. */
  make(...changes: ChangeValue[]): boolean {
    return this.household.make(...changes);
  }

  /** How many changes wait to be sent. */
  get waiting(): number {
    return this.#sync.state.waiting.count;
  }

  /** Puts the caret at the end of a row's words. */
  tap(paper: Paper, id: string, parentId = paper.id) {
    const words = this.found(id)?.title ?? this.line(id)?.text ?? "";
    this.editor.goTo({ paper, id, parentId, isTitle: false }, words.length);
  }

  /** Types in the row someone is on, a letter at a time. */
  type(words: string) {
    for (const letter of words) {
      const on = this.editor.on.get();
      if (!on) throw new Error(`Nobody is typing, with ${letter} of ${words} to type.`);
      const value = on.text.slice(0, on.from) + letter + on.text.slice(on.to);
      this.editor.type(on.id, value, on.from + 1);
    }
  }

  /** An item, or undefined once it's gone. */
  found(id: string): Item | undefined {
    return this.view.item(id);
  }

  /** A line, or undefined once it's gone. */
  line(id: string): Line | undefined {
    return this.view.rows.line.get(id);
  }

  #kept(row: RowOf, at: number): KeptRow {
    const bytes = toBinary(RowSchema, create(RowSchema, { seq: 1n, row }));
    return { key: `kept ${at}`, seq: 1, row: bytes };
  }

  #copyOf(rows: KeptRow[]) {
    return {
      copy: { ...emptyCopy("one"), cursor: 1, complete: true },
      ...{ rows, changes: [], pictures: [] },
    };
  }
}
