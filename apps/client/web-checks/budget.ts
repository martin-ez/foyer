import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { timestampNow } from "@bufbuild/protobuf/wkt";
import { newId, orderBetween, syncPath } from "@foyer/shared";
import { type BudgetKind, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import {
  type ChangeSchema,
  DeviceMessageSchema,
  type HouseholdMessage,
  HouseholdMessageSchema,
} from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { expect, type Page } from "@playwright/test";

type ChangeInit = MessageInitShape<typeof ChangeSchema>["change"];
type DeviceMessageInit = MessageInitShape<typeof DeviceMessageSchema>;

type BudgetSocket = { socket: WebSocket; received: number[][] };

declare global {
  var budgetDevice: BudgetSocket | undefined;
}

/** A budget item to add: what it is, its name, and what it comes to each month, in cents, due on
 *  `date`, or the first of December 2026, and paid by hand or not. */
export type BudgetLine = {
  kind: BudgetKind;
  title: string;
  cents: bigint;
  date?: string;
  paidByHand?: boolean;
};

const waiting = { timeout: 60_000 };

/** Adds `lines` to the household's Budget space, in their order within each kind, as another
 *  device of the member signed in on `page` would, and waits until the household has them. */
export async function addToBudget(page: Page, lines: readonly BudgetLine[]): Promise<void> {
  const address = new URL(syncPath, page.url());
  address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
  await page.evaluate(async (url) => {
    const socket = new WebSocket(url);
    socket.binaryType = "arraybuffer";
    const device: BudgetSocket = { socket, received: [] };
    socket.onmessage = ({ data }) => {
      if (typeof data !== "string") device.received.push([...new Uint8Array(data)]);
    };
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = reject;
    });
    globalThis.budgetDevice = device;
  }, address.toString());

  try {
    const spaceId = await budgetSpaceId(page);
    const last = new Map<BudgetKind, string>();
    const changes = lines.flatMap((line): ChangeInit[] => {
      const { kind, title, cents, date = "2026-12-01", paidByHand = false } = line;
      const itemId = newId();
      const position = orderBetween(last.get(kind) ?? null, null);
      last.set(kind, position);
      const item = { itemId, kind: ItemKind.BUDGET, spaceId, title, budgetKind: kind };
      return [
        {
          case: "itemCreate",
          value: { ...item, amount: cents, repeat: "FREQ=MONTHLY", date, paidByHand },
        },
        { case: "itemSetPosition", value: { itemId, position } },
      ];
    });
    await push(page, changes);
  } finally {
    await page.evaluate(() => globalThis.budgetDevice?.socket.close());
  }
}

/** Adds below the line `words` with the + beside it, shown once the line is hovered or holds the
 *  caret, choosing `choice` in the menu it opens, such as Item here or Heading 2. */
export async function addBelow(page: Page, words: string, choice: string): Promise<void> {
  await page.getByRole("button", { name: `Add a line below ${words}`, exact: true }).click();
  await page
    .getByRole("menu", { name: "Add a line" })
    .getByRole("menuitem", { name: choice, exact: true })
    .click();
}

async function budgetSpaceId(page: Page): Promise<string> {
  let cursor = 0n;
  for (;;) {
    const before = (await replies(page)).length;
    await send(page, { case: "pull", value: { cursor } });
    await expect.poll(async () => (await replies(page)).length, waiting).toBeGreaterThan(before);
    const reply = (await replies(page)).at(-1);
    if (!reply) throw new Error("No reply to the pull");
    for (const { row } of reply.rows) {
      if (row.case === "space" && row.value.kind === SpaceKind.BUDGET) return row.value.id;
    }
    if (reply.done) throw new Error("The household has no Budget space");
    cursor = reply.cursor;
  }
}

async function push(page: Page, changes: ChangeInit[]): Promise<void> {
  const sent = changes.map((change) => ({ changeId: newId(), at: timestampNow(), change }));
  await send(page, { case: "push", value: { pushId: newId(), changes: sent } });
  await expect
    .poll(async () => {
      const results = (await received(page)).flatMap((message) =>
        message.case === "committed" ? message.value.results : [],
      );
      const refused = results.find(({ result }) => result.case === "refused");
      if (refused?.result.case === "refused") throw new Error(refused.result.value.reason);
      const done = new Set(results.map(({ changeId }) => changeId));
      return sent.filter(({ changeId }) => !done.has(changeId)).length;
    }, waiting)
    .toBe(0);
}

async function send(page: Page, message: DeviceMessageInit["message"]): Promise<void> {
  const bytes = [...toBinary(DeviceMessageSchema, create(DeviceMessageSchema, { message }))];
  await page.evaluate((sent) => globalThis.budgetDevice?.socket.send(new Uint8Array(sent)), bytes);
}

async function received(page: Page): Promise<HouseholdMessage["message"][]> {
  const all = await page.evaluate(() => globalThis.budgetDevice?.received ?? []);
  return all.map((bytes) => fromBinary(HouseholdMessageSchema, new Uint8Array(bytes)).message);
}

async function replies(page: Page) {
  return (await received(page)).flatMap((message) =>
    message.case === "pullReply" ? [message.value] : [],
  );
}
