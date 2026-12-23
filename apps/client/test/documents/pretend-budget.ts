import { create, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import {
  type BudgetOften,
  type ChangeValue,
  change,
  changeAmount,
  changeOften,
  newBudgetHeading,
  newBudgetItem,
  newId,
} from "@foyer/shared/documents";
import type { BudgetKind } from "@foyer/shared/gen/foyer/documents/v1/budget_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Line } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { RowSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { HouseholdMessageSchema } from "@foyer/shared/gen/foyer/documents/v1/sync_pb";
import { budgetOf, rowsOfKind } from "../../src/documents/budget/budget-now";
import { BudgetPaper } from "../../src/documents/budget/budget-paper";
import { OpenThings } from "../../src/documents/frame/open-things";
import { Places } from "../../src/documents/frame/places";
import { clock } from "../../src/documents/household/clock";
import { Household } from "../../src/documents/household/household";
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

type RowOf = NonNullable<MessageInitShape<typeof RowSchema>["row"]>;

const noPhotos: Photos = {
  pick: async () => [],
  prepare: async () => null,
  show: () => "",
  hide: () => {},
};

/** Alex's device, open on a household's Budget in dollars, with a pen in every row. What it sends is
 *  never answered, so it shows what the device foresees. */
export class PretendBudget {
  readonly alex = newId();
  readonly marta = newId();
  readonly budget = newId();
  readonly home = newId();
  readonly places: Places;
  readonly household: Household;
  readonly editor: Editor;
  readonly #sync: Sync;
  readonly #rows: RowOf[] = [];
  #socket: SocketEvents | null = null;
  #cursor = 1;
  #stops: (() => void)[] = [];

  constructor(currency = "USD") {
    clock.set({ today, timeZone: "Europe/Madrid" });
    const space = (id: string, title: string, kind: SpaceKind) =>
      this.#rows.push({
        case: "item",
        value: { id, spaceId: id, title, space: { kind, shared: true, colour: "sage" } },
      });
    this.#rows.push(
      { case: "household", value: { currency } },
      { case: "member", value: { id: this.alex, name: "Alex" } },
      { case: "member", value: { id: this.marta, name: "Marta" } },
    );
    space(this.budget, "", SpaceKind.BUDGET);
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
    const browser = new PretendBrowser("/new/budget");
    this.places = new Places(browser.load(), new OpenThings(), (id) => [{ id, way: "place" }]);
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

  /** Has the household send the rows the device pulls as it connects. */
  send(...rows: RowOf[]) {
    const sent = rows.map((row) => ({ seq: BigInt(++this.#cursor), row }));
    const cursor = BigInt(this.#cursor);
    this.receive({ case: "pullReply", value: { rows: sent, cursor, done: true } });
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

  /** Adds a budget item at the end of its kind, and gives its id. */
  item(kind: BudgetKind, title: string, amount = 0, often: BudgetOften = "monthly"): string {
    const { id, changes } = newBudgetItem(this.#section(kind), this.#lastOf(kind), today, title);
    this.make(...changes);
    const item = this.view.item(id);
    this.make(...changeAmount(id, amount), ...(item ? changeOften(item, often, today) : []));
    return id;
  }

  /** Adds a heading at the end of a kind, and gives its id. */
  heading(kind: BudgetKind, text: string): string {
    const { id, changes } = newBudgetHeading(this.#section(kind), null, text);
    this.make(...changes);
    return id;
  }

  /** Starts a draft and opens it. */
  draft(name = "Tighter"): string {
    const draftId = newId();
    this.make(change({ case: "draftCreate", value: { draftId, name } }));
    this.household.openDraft(draftId);
    return draftId;
  }

  /** A page of the Budget to write on. */
  paper(pageId = "budget"): BudgetPaper {
    return new BudgetPaper(this.budget, pageId);
  }

  /** Puts the caret at the end of a row's words. */
  tap(paper: Paper, id: string) {
    const words = this.found(id)?.title ?? this.line(id)?.text ?? "";
    this.editor.goTo({ paper, id, parentId: this.budget, isTitle: false }, words.length);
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

  /** The names of what a page of the Budget lists, in order. */
  names(pageId = "budget"): string[] {
    return this.paper(pageId)
      .rows(this.view)
      .map(({ row }) => (row.is === "item" ? row.item.title : `# ${row.line.text}`));
  }

  /** An item, or undefined once it's gone. */
  found(id: string): Item | undefined {
    return this.view.item(id);
  }

  /** A line, or undefined once it's gone. */
  line(id: string): Line | undefined {
    return this.view.rows.line.get(id);
  }

  #section(kind: BudgetKind) {
    const now = budgetOf(this.view, today);
    if (!now) throw new Error("There's no Budget.");
    return rowsOfKind(now, kind);
  }

  #lastOf(kind: BudgetKind) {
    return this.#section(kind).rows.at(-1)?.id ?? null;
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
