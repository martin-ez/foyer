import { exports } from "cloudflare:workers";
import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { encodeSamples, newId, syncPath } from "@foyer/shared";
import { Input, type StrokeAddSchema, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import {
  BudgetKind,
  type ItemCreateSchema,
  ItemKind,
  type ItemSetKindSchema,
  RepeatFrom,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { ListLineCreateSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import type { PageCreateSchema } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import {
  StickerKind,
  type StickerPlaceSchema,
} from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import {
  type ChangeSchema,
  DeviceMessageSchema,
  type HouseholdMessage,
  HouseholdMessageSchema,
  type Row,
} from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import type {
  TextBlockCreateSchema,
  TextGroupCreateSchema,
} from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { theHousehold } from "../src/household";
import { backendUrl } from "./backend";

/** A change as a test writes it. */
export type ChangeInit = MessageInitShape<typeof ChangeSchema>;

type Received = NonNullable<HouseholdMessage["message"]["case"]>;
type Message<Case extends Received> = Extract<HouseholdMessage["message"], { case: Case }>["value"];

const waitLimit = 2000;

/** Signs a member in without Google, and returns their id and a session token. The email must be
 *  on the test allowlist. */
export async function signIn(email: string): Promise<{ memberId: string; token: string }> {
  const member = await theHousehold().joinWithoutGoogle(email);
  if (!member) throw new Error(`${email} isn't on the test allowlist`);
  return { memberId: member.id, token: await theHousehold().startSession(member.id) };
}

/** Opens a sync connection to the backend, as a device would, with the request's headers, at the
 *  deployed backend's address unless `baseUrl` gives another. */
export async function openConnection(
  headers: HeadersInit,
  baseUrl = backendUrl,
): Promise<Response> {
  return exports.default.fetch(
    new Request(`${baseUrl}${syncPath}`, { headers: { Upgrade: "websocket", ...headers } }),
  );
}

/** A device connected to the household, which keeps what the household sends it. */
export class Device {
  readonly #socket: WebSocket;
  readonly #unread: HouseholdMessage["message"][] = [];
  #arrived: () => void = () => {};

  /** Resolves with the close code and reason once the connection closes. */
  readonly closed: Promise<{ code: number; reason: string }>;

  private constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.accept();
    let reading = Promise.resolve();
    socket.addEventListener("message", ({ data }) => {
      reading = reading.then(async () => {
        if (typeof data === "string") this.#unread.push({ case: undefined, value: undefined });
        else this.#unread.push(fromBinary(HouseholdMessageSchema, await bytesOf(data)).message);
        this.#arrived();
      });
    });
    this.closed = new Promise((resolve) => {
      socket.addEventListener("close", ({ code, reason }) => {
        resolve({ code, reason });
        this.#arrived();
      });
    });
  }

  /** Connects with a session token, as the iPad app does. */
  static async connect(token: string): Promise<Device> {
    return Device.from(await openConnection({ Authorization: `Bearer ${token}` }));
  }

  /** Connects with the connection a response opened. */
  static from(response: Response): Device {
    if (!response.webSocket) throw new Error(`No connection opened: ${response.status}`);
    return new Device(response.webSocket);
  }

  /** The number the household sent when the connection opened. */
  async welcome(): Promise<number> {
    return Number((await this.next("welcome")).seq);
  }

  /** Sends changes in one push and returns what became of each. */
  async push(...changes: ChangeInit[]): Promise<Message<"committed">> {
    const pushId = newId();
    this.send({ case: "push", value: { pushId, changes } });
    const committed = await this.next("committed");
    if (committed.pushId !== pushId) throw new Error("The answer is for another push");
    return committed;
  }

  /** Pulls once from a cursor. */
  async pull(cursor: number): Promise<Message<"pullReply">> {
    this.send({ case: "pull", value: { cursor: BigInt(cursor) } });
    return this.next("pullReply");
  }

  /** Pulls from a cursor until it has caught up, and returns every reply. */
  async catchUp(cursor = 0): Promise<Message<"pullReply">[]> {
    const replies = [await this.pull(cursor)];
    for (let last = replies[0]; last && !last.done; last = replies.at(-1)) {
      replies.push(await this.pull(Number(last.cursor)));
    }
    return replies;
  }

  /** Pulls a page's ink once from a cursor. */
  async pullInk(pageId: string, cursor: number): Promise<Message<"pullReply">> {
    this.send({ case: "pull", value: { cursor: BigInt(cursor), pageId } });
    return this.next("pullReply");
  }

  /** Pulls a page's ink from a cursor until it has caught up, and returns every reply. */
  async catchUpInk(pageId: string, cursor = 0): Promise<Message<"pullReply">[]> {
    const replies = [await this.pullInk(pageId, cursor)];
    for (let last = replies[0]; last && !last.done; last = replies.at(-1)) {
      replies.push(await this.pullInk(pageId, Number(last.cursor)));
    }
    return replies;
  }

  /** Sends a message, as bytes, or as text. */
  send(message: MessageInitShape<typeof DeviceMessageSchema>["message"] | string): void {
    if (typeof message === "string") this.#socket.send(message);
    else this.#socket.send(toBinary(DeviceMessageSchema, create(DeviceMessageSchema, { message })));
  }

  /** Sends bytes as they are. */
  sendBytes(bytes: Uint8Array): void {
    this.#socket.send(bytes);
  }

  /** Waits for the next message of a kind that hasn't been read, and reads it. */
  async next<Case extends Received>(kind: Case): Promise<Message<Case>> {
    for (;;) {
      const index = this.#unread.findIndex((message) => message.case === kind);
      const [message] = index >= 0 ? this.#unread.splice(index, 1) : [];
      if (message) return message.value as Message<Case>;
      if (!(await this.#nextArrival())) throw new Error(`No ${kind} arrived`);
    }
  }

  /** The rows in every Updates message that arrived and hasn't been read, once the household has
   *  handled everything the device sent before. Reads them. */
  async updates(): Promise<Row[]> {
    return (await this.all("updates")).flatMap(({ rows }) => rows);
  }

  /** Every message of a kind that arrived and hasn't been read, once the household has handled
   *  everything the device sent before. Reads them. */
  async all<Case extends Received>(kind: Case): Promise<Message<Case>[]> {
    await this.settle();
    return this.#read(kind);
  }

  /** Waits until the household has handled everything the device sent, and sent what that made it
   *  send to this device and others, by pulling and waiting for the reply, which comes in order.
   *  The runtime answers "ping" without waiting for the household. */
  async settle(): Promise<void> {
    await this.pull(Number.MAX_SAFE_INTEGER);
  }

  #read<Case extends Received>(kind: Case): Message<Case>[] {
    const found: Message<Case>[] = [];
    for (let index = this.#unread.findIndex(({ case: each }) => each === kind); index >= 0; ) {
      const [message] = this.#unread.splice(index, 1);
      if (message) found.push(message.value as Message<Case>);
      index = this.#unread.findIndex(({ case: each }) => each === kind);
    }
    return found;
  }

  /** Says the device is now on a page. */
  enter(pageId: string): void {
    this.send({ case: "enter", value: { pageId } });
  }

  /** Says the device is now in a space's list, and on a page beside it, if `pageId` names one. */
  enterList(listSpaceId: string, pageId = ""): void {
    this.send({ case: "enter", value: { pageId, listSpaceId } });
  }

  /** Says what the device's person is typing in a line, and where their caret is. */
  typing(lineId: string, text: string, caret = text.length): void {
    this.send({ case: "typing", value: { lineId, text, caret } });
  }

  /** Says the device left its page and its list. */
  leave(): void {
    this.send({ case: "leave", value: {} });
  }

  /** Says where the device is pointing on its page, and the sticker its person carries there. */
  point(x: number, y: number, stickerId = ""): void {
    this.send({ case: "point", value: { x, y, stickerId } });
  }

  /** Says the device's person is writing in a line of typed text. */
  lock(lineId: string): void {
    this.send({ case: "lock", value: { lineId } });
  }

  /** Says the device's person left the line they were writing in. */
  unlock(lineId: string): void {
    this.send({ case: "unlock", value: { lineId } });
  }

  /** Sends "ping" and waits for "pong", which the runtime answers without waiting for the
   *  household. */
  async ping(): Promise<void> {
    this.send("ping");
    await this.#nextText();
  }

  close(): void {
    this.#socket.close(1000, "Done");
  }

  async #nextText(): Promise<void> {
    for (;;) {
      const index = this.#unread.findIndex((message) => message.case === undefined);
      if (index >= 0) {
        this.#unread.splice(index, 1);
        return;
      }
      if (!(await this.#nextArrival())) throw new Error("No pong arrived");
    }
  }

  #nextArrival(): Promise<boolean> {
    return new Promise((resolve) => {
      const timeout = setTimeout(() => resolve(false), waitLimit);
      this.#arrived = () => {
        clearTimeout(timeout);
        resolve(true);
      };
    });
  }
}

async function bytesOf(data: ArrayBuffer | Blob): Promise<Uint8Array> {
  return new Uint8Array(data instanceof Blob ? await data.arrayBuffer() : data);
}

type Made = { changeId?: string; at?: ChangeInit["at"] };

/** Creates a space, made by the device now unless `made` says otherwise. */
export function spaceCreate(
  space: { spaceId?: string; kind?: SpaceKind; name: string; colour?: string },
  made: Made = {},
): ChangeInit {
  const value = { spaceId: newId(), kind: SpaceKind.SHARED, ...space };
  return { ...madeNow(made), change: { case: "spaceCreate", value } };
}

/** Renames a space, made by the device now unless `made` says otherwise. */
export function spaceRename(spaceId: string, name: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "spaceRename", value: { spaceId, name } } };
}

/** Changes a space's colour, made by the device now unless `made` says otherwise. */
export function spaceSetColour(spaceId: string, colour: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "spaceSetColour", value: { spaceId, colour } } };
}

/** Archives a space, or restores it when `archived` is false, made by the device now unless `made`
 *  says otherwise. */
export function spaceSetArchived(spaceId: string, archived: boolean, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "spaceSetArchived", value: { spaceId, archived } } };
}

/** Shows or hides a space's done tasks for everyone in it, made by the device now unless `made`
 *  says otherwise. */
export function spaceSetShowDone(spaceId: string, showDone: boolean, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "spaceSetShowDone", value: { spaceId, showDone } } };
}

/** Creates a page, made by the device now unless `made` says otherwise. */
export function pageCreate(
  page: MessageInitShape<typeof PageCreateSchema>,
  made: Made = {},
): ChangeInit {
  return { ...madeNow(made), change: { case: "pageCreate", value: page } };
}

/** Deletes a page added to a note, made by the device now unless `made` says otherwise. */
export function pageDelete(pageId: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "pageDelete", value: { pageId } } };
}

/** Changes the guides printed on a page, made by the device now unless `made` says otherwise. */
export function pageSetGuides(pageId: string, guides: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "pageSetGuides", value: { pageId, guides } } };
}

/** Creates a task, made by the device now unless `made` says otherwise. */
export function itemCreate(
  item: Omit<MessageInitShape<typeof ItemCreateSchema>, "$typeName"> & { spaceId: string },
  made: Made = {},
): ChangeInit {
  const value = { itemId: newId(), kind: ItemKind.TASK, title: "Buy milk", ...item };
  return { ...madeNow(made), change: { case: "itemCreate", value } };
}

/** Creates a budget item: an Expense of 45.00 due on 2026-12-01 and monthly after, paid
 *  automatically, unless `item` says otherwise, made by the device now unless `made` does. */
export function budgetItemCreate(
  item: Omit<MessageInitShape<typeof ItemCreateSchema>, "$typeName"> & { spaceId: string },
  made: Made = {},
): ChangeInit {
  return itemCreate(
    {
      kind: ItemKind.BUDGET,
      title: "Electricity",
      budgetKind: BudgetKind.EXPENSE,
      amount: 4500n,
      repeat: "FREQ=MONTHLY",
      date: "2026-12-01",
      ...item,
    },
    made,
  );
}

/** Sets a Debt's balance on a day, and its yearly rate from then if `rate` is given, with a new
 *  statement, made by the device now unless `made` says otherwise. */
export function debtSetStatement(
  statement: { itemId: string; on: string; balance: bigint; rate?: number; statementId?: string },
  made: Made = {},
): ChangeInit {
  const value = { statementId: newId(), ...statement };
  return { ...madeNow(made), change: { case: "debtSetStatement", value } };
}

/** Deletes a Debt's statement, made by the device now unless `made` says otherwise. */
export function debtDeleteStatement(statementId: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "debtDeleteStatement", value: { statementId } } };
}

/** Opens a new draft of the Budget space, made by the device now unless `made` says otherwise. */
export function draftCreate(name: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "draftCreate", value: { draftId: newId(), name } } };
}

/** Makes any other change to the Budget space's drafts, made by the device now unless `made` says
 *  otherwise. */
export function draftChange(
  change: Exclude<ChangeInit["change"], undefined> & {
    case:
      | "draftRename"
      | "draftChange"
      | "draftUndoChange"
      | "draftUndoStatement"
      | "draftDiscard"
      | "draftApply"
      | "draftFromVersion";
  },
  made: Made = {},
): ChangeInit {
  return { ...madeNow(made), change };
}

/** Changes how much a budget item comes to, made by the device now unless `made` says otherwise. */
export function itemSetAmount(itemId: string, amount: bigint, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "itemSetAmount", value: { itemId, amount } } };
}

/** Changes what a budget item is, with the date it's next due when a Budget becomes another kind,
 *  made by the device now unless `made` says otherwise. */
export function itemSetBudgetKind(
  itemId: string,
  budgetKind: BudgetKind,
  date = "",
  made: Made = {},
): ChangeInit {
  const value = { itemId, budgetKind, date };
  return { ...madeNow(made), change: { case: "itemSetBudgetKind", value } };
}

/** Changes whether a budget item is paid by hand, made by the device now unless `made` says
 *  otherwise. */
export function itemSetPaidByHand(
  itemId: string,
  paidByHand: boolean,
  made: Made = {},
): ChangeInit {
  const value = { itemId, paidByHand };
  return { ...madeNow(made), change: { case: "itemSetPaidByHand", value } };
}

/** Places a task's sticker, made by the device now unless `made` says otherwise. */
export function stickerPlace(
  sticker: Omit<MessageInitShape<typeof StickerPlaceSchema>, "$typeName"> & {
    pageId: string;
    itemId: string;
  },
  made: Made = {},
): ChangeInit {
  const value = { stickerId: newId(), kind: StickerKind.TASK, x: 36, y: 36, ...sticker };
  return { ...madeNow(made), change: { case: "stickerPlace", value } };
}

/** Changes a task's title, made by the device now unless `made` says otherwise. */
export function itemSetTitle(itemId: string, title: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "itemSetTitle", value: { itemId, title } } };
}

/** Changes a task's description, made by the device now unless `made` says otherwise. */
export function itemSetDescription(
  itemId: string,
  description: string,
  made: Made = {},
): ChangeInit {
  return {
    ...madeNow(made),
    change: { case: "itemSetDescription", value: { itemId, description } },
  };
}

/** Changes or clears a task's date, made by the device now unless `made` says otherwise. */
export function itemSetDate(itemId: string, date: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "itemSetDate", value: { itemId, date } } };
}

/** Sets or clears a task's time of day, made by the device now unless `made` says otherwise. */
export function itemSetTime(itemId: string, time: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "itemSetTime", value: { itemId, time } } };
}

/** Sets the rule a task repeats by, or stops it repeating when the rule is empty, made by the
 *  device now unless `made` says otherwise. The next date comes from the schedule unless `from`
 *  says otherwise. */
export function itemSetRepeat(
  itemId: string,
  repeat: string,
  from = RepeatFrom.SCHEDULE,
  made: Made = {},
): ChangeInit {
  const value = { itemId, repeat, repeatFrom: repeat === "" ? RepeatFrom.UNSPECIFIED : from };
  return { ...madeNow(made), change: { case: "itemSetRepeat", value } };
}

/** Puts an item under another, or back at the top of its space when `parentId` is empty, made by
 *  the device now unless `made` says otherwise. */
export function itemSetParent(itemId: string, parentId: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "itemSetParent", value: { itemId, parentId } } };
}

/** Turns a task into a note or an event, with the event's time when given, made by the device now
 *  unless `made` says otherwise. */
export function itemSetKind(
  itemId: string,
  kind: ItemKind,
  time: Omit<MessageInitShape<typeof ItemSetKindSchema>, "$typeName" | "itemId" | "kind"> = {},
  made: Made = {},
): ChangeInit {
  return { ...madeNow(made), change: { case: "itemSetKind", value: { itemId, kind, ...time } } };
}

/** Moves an item within its list, made by the device now unless `made` says otherwise. */
export function itemSetPosition(itemId: string, position: string, made: Made = {}): ChangeInit {
  const value = { itemId, position };
  return { ...madeNow(made), change: { case: "itemSetPosition", value } };
}

/** Moves a task to another space, made by the device now unless `made` says otherwise. */
export function itemMove(itemId: string, spaceId: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "itemMove", value: { itemId, spaceId } } };
}

/** Deletes a task, made by the device now unless `made` says otherwise. */
export function itemDelete(itemId: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "itemDelete", value: { itemId } } };
}

/** Moves a sticker, on a calendar page to the day `occurrence` names unless it's empty, made by
 *  the device now unless `made` says otherwise. */
export function stickerMove(
  stickerId: string,
  x: number,
  y: number,
  made: Made = {},
  occurrence = "",
): ChangeInit {
  const value = { stickerId, x, y, occurrence };
  return { ...madeNow(made), change: { case: "stickerMove", value } };
}

/** Removes a sticker, made by the device now unless `made` says otherwise. */
export function stickerRemove(stickerId: string, made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "stickerRemove", value: { stickerId } } };
}

/** Ticks a task, made by the device now unless `made` says otherwise. */
export function taskTick(
  tick: { itemId: string; completionId?: string; occurrence?: string; nextDate?: string },
  made: Made = {},
): ChangeInit {
  const value = { completionId: newId(), ...tick };
  return { ...madeNow(made), change: { case: "taskTick", value } };
}

/** Unticks a task, made by the device now unless `made` says otherwise. */
export function taskUntick(
  untick: { itemId: string; occurrence?: string },
  made: Made = {},
): ChangeInit {
  return { ...madeNow(made), change: { case: "taskUntick", value: untick } };
}

/** The id of what a change creates or acts on: a space, a page, an item, a sticker or a
 *  completion. A tick names the completion it adds. */
export function idOf({ change }: ChangeInit): string {
  switch (change?.case) {
    case "spaceCreate":
    case "spaceRename":
    case "spaceSetArchived":
    case "spaceSetShowDone":
      return change.value.spaceId ?? "";
    case "pageCreate":
    case "pageDelete":
    case "pageSetGuides":
      return change.value.pageId ?? "";
    case "itemCreate":
    case "itemSetTitle":
    case "itemSetDescription":
    case "itemSetDate":
    case "itemSetTime":
    case "itemMove":
    case "itemDelete":
    case "itemSetRepeat":
    case "itemSetParent":
    case "itemSetKind":
    case "itemSetPosition":
    case "itemSetAmount":
    case "itemSetBudgetKind":
    case "itemSetPaidByHand":
    case "taskUntick":
    case "taskToListLine":
      return change.value.itemId ?? "";
    case "listLineCreate":
    case "listLineEdit":
    case "listLineMove":
    case "listLineDelete":
    case "listLineToTask":
      return change.value.lineId ?? "";
    case "taskTick":
      return change.value.completionId ?? "";
    case "debtSetStatement":
    case "debtDeleteStatement":
      return change.value.statementId ?? "";
    case "draftCreate":
    case "draftRename":
    case "draftChange":
    case "draftUndoChange":
    case "draftDiscard":
    case "draftApply":
    case "draftFromVersion":
      return change.value.draftId ?? "";
    case "stickerPlace":
    case "stickerMove":
    case "stickerRemove":
      return change.value.stickerId ?? "";
    case "textGroupCreate":
    case "textGroupMove":
    case "textGroupResize":
    case "textGroupDelete":
      return change.value.groupId ?? "";
    case "textBlockCreate":
    case "textBlockEdit":
    case "textBlockDelete":
    case "textBlockMove":
      return change.value.blockId ?? "";
    case "strokeAdd":
      return change.value.strokeId ?? "";
    default:
      throw new Error("The change names no id");
  }
}

/** Makes a text group, 300 points wide near the page's top-left corner unless `group` says
 *  otherwise, made by the device now unless `made` says otherwise. */
export function textGroupCreate(
  group: Omit<MessageInitShape<typeof TextGroupCreateSchema>, "$typeName"> & { pageId: string },
  made: Made = {},
): ChangeInit {
  const value = { groupId: newId(), x: 36, y: 36, width: 300, ...group };
  return { ...madeNow(made), change: { case: "textGroupCreate", value } };
}

/** Adds a paragraph to a text group, made by the device now unless `made` says otherwise. */
export function textBlockCreate(
  block: Omit<MessageInitShape<typeof TextBlockCreateSchema>, "$typeName"> & { groupId: string },
  made: Made = {},
): ChangeInit {
  const value = { blockId: newId(), order: "V", markdown: "Buy milk", ...block };
  return { ...madeNow(made), change: { case: "textBlockCreate", value } };
}

/** Makes any other change to text, made by the device now unless `made` says otherwise. */
export function textChange(
  change: Exclude<ChangeInit["change"], undefined> & {
    case:
      | "textGroupMove"
      | "textGroupResize"
      | "textGroupDelete"
      | "textBlockEdit"
      | "textBlockDelete"
      | "textBlockMove";
  },
  made: Made = {},
): ChangeInit {
  return { ...madeNow(made), change };
}

/** Adds a line of text to a space's list, at its top at position "V" unless `line` says otherwise,
 *  made by the device now unless `made` says otherwise. */
export function listLineCreate(
  line: Omit<MessageInitShape<typeof ListLineCreateSchema>, "$typeName"> & { spaceId: string },
  made: Made = {},
): ChangeInit {
  const value = { lineId: newId(), position: "V", markdown: "Seeds to buy", ...line };
  return { ...madeNow(made), change: { case: "listLineCreate", value } };
}

/** Makes any other change to a list's lines, made by the device now unless `made` says
 *  otherwise. */
export function listLineChange(
  change: Exclude<ChangeInit["change"], undefined> & {
    case: "listLineEdit" | "listLineMove" | "listLineDelete" | "listLineToTask" | "taskToListLine";
  },
  made: Made = {},
): ChangeInit {
  return { ...madeNow(made), change };
}

/** Adds a short stroke of a Pencil's pen, drawn and made by the device now unless `stroke` and
 *  `made` say otherwise. */
export function strokeAdd(
  stroke: Omit<MessageInitShape<typeof StrokeAddSchema>, "$typeName"> & { pageId: string },
  made: Made = {},
): ChangeInit {
  const value = {
    strokeId: newId(),
    drawnAt: timestampFromMs(Date.now()),
    input: Input.PENCIL,
    tool: Tool.PEN,
    colour: 0x1a1a1a,
    size: 2,
    samples: encodeSamples({ x: [40, 41.5], y: [60, 62.25], time: [0, 4], force: [0.4, 0.5] }),
    ...stroke,
  };
  return { ...madeNow(made), change: { case: "strokeAdd", value } };
}

/** Erases strokes, made by the device now unless `made` says otherwise. */
export function strokeErase(strokeIds: string[], made: Made = {}): ChangeInit {
  return { ...madeNow(made), change: { case: "strokeErase", value: { strokeIds } } };
}

/** Makes changes one action, sharing a new action id unless `actionId` says otherwise. */
export function together(changes: ChangeInit[], actionId = newId()): ChangeInit[] {
  return changes.map((change) => ({ ...change, actionId }));
}

function madeNow(made: Made): Made {
  return { changeId: newId(), at: timestampFromMs(Date.now()), ...made };
}

/** When a change was made, `ms` milliseconds since 1970. */
export const madeAt = timestampFromMs;
