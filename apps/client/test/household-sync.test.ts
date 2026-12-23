import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { timestampFromMs, timestampMs } from "@bufbuild/protobuf/wkt";
import {
  a4Portrait,
  byPosition,
  dayPageId,
  dayTimeline,
  decodeSamples,
  encodeSamples,
  heightOfTime,
  itemPageId,
  itemStickerSize,
  newId,
  noteHeadRoom,
  pageMargin,
  type RepeatRule,
  signedOutCloseCode,
  stickerGap,
  weekPageSize,
} from "@foyer/shared";
import {
  BudgetDraftChangeKind,
  BudgetDraftTarget,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { Input, StrokeSchema, Tool } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { BudgetKind, ItemKind, RepeatFrom } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { PageKind } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import {
  CalendarState,
  type Space,
  SpaceKind,
  SpaceSchema,
} from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import {
  type Change,
  ChangeSchema,
  type DeviceMessage,
  DeviceMessageSchema,
  HouseholdMessageSchema,
  type Push,
  RowKind,
  RowSchema,
} from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { TextBlockSchema, TextGroupSchema } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boundsOf } from "../src/ink/stroke-outline";
import { untitledNoteTitle } from "../src/notebook/notes";
import { localToday } from "../src/page/calendar-date";
import { stickerSize, stickersOn } from "../src/page/sticker-layout";
import {
  archivedSpaceOf,
  type Connect,
  type ConnectionEvents,
  eraseLimit,
  type HouseholdStore,
  HouseholdSync,
  type KeptChange,
  type KeptHousehold,
  type KeptRow,
  type KeptSpaces,
  keepAliveInterval,
  longestReconnectDelay,
  pushChangeLimit,
  silenceLimit,
  type UnsentChanges,
} from "../src/sync/household-sync";
import { keptPages, recentPagesKept } from "../src/sync/kept-pages";
import { reportEvents, syncAddress } from "../src/sync/socket";
import { dayList, daySpaces, todayList } from "../src/tasks/task-lists";
import { blocksIn } from "../src/text/text-groups";
import { estimateTextHeight } from "../src/text/text-height";

type RowInit = MessageInitShape<typeof RowSchema>;

const me = "019a8f4e-5c00-7000-8000-000000000001";
const housemate = "019a8f4e-5c00-7000-8000-000000000002";

class HouseholdEnd {
  readonly received: DeviceMessage[] = [];
  readonly texts: string[] = [];
  closedByDevice = false;

  constructor(readonly events: ConnectionEvents) {}

  send(data: Uint8Array | string) {
    if (typeof data === "string") this.texts.push(data);
    else this.received.push(fromBinary(DeviceMessageSchema, data));
  }

  close() {
    this.closedByDevice = true;
  }

  welcome(seq: number, memberId = me, generation = "") {
    this.#say({ case: "welcome", value: { seq: BigInt(seq), memberId, generation } });
  }

  freeze(why: string) {
    this.#say({ case: "frozen", value: { why } });
  }

  reply(rows: RowInit[], cursor: number, done = true) {
    this.#say({ case: "pullReply", value: { rows, cursor: BigInt(cursor), done } });
  }

  inkReply(pageId: string, rows: RowInit[], cursor: number, done = true) {
    this.#say({ case: "pullReply", value: { pageId, rows, cursor: BigInt(cursor), done } });
  }

  update(...rows: RowInit[]) {
    this.#say({ case: "updates", value: { rows } });
  }

  commit(push: Push, refused: Record<string, string> = {}, firstSeq = 100) {
    const results = push.changes.map(({ changeId }, index) => ({
      changeId,
      result: refused[changeId]
        ? { case: "refused" as const, value: { reason: refused[changeId] } }
        : { case: "seq" as const, value: BigInt(firstSeq + index) },
    }));
    this.#say({ case: "committed", value: { pushId: push.pushId, results } });
  }

  closeWith(code: number) {
    this.events.closed(code);
  }

  here(pageId: string, ...memberIds: string[]) {
    this.#say({
      case: "here",
      value: { pageId, members: memberIds.map((memberId) => ({ memberId })) },
    });
  }

  entered(): string[] {
    return this.received.flatMap(({ message }) =>
      message.case === "enter" ? [message.value.pageId] : [],
    );
  }

  pulls(): number[] {
    return this.received.flatMap(({ message }) =>
      message.case === "pull" && message.value.pageId === "" ? [Number(message.value.cursor)] : [],
    );
  }

  inkPulls(): { pageId: string; cursor: number }[] {
    return this.received.flatMap(({ message }) =>
      message.case === "pull" && message.value.pageId !== ""
        ? [{ pageId: message.value.pageId, cursor: Number(message.value.cursor) }]
        : [],
    );
  }

  pushes(): Push[] {
    return this.received.flatMap(({ message }) => (message.case === "push" ? [message.value] : []));
  }

  lastPush(): Push {
    const push = this.pushes().at(-1);
    if (!push) throw new Error("Nothing was pushed");
    return push;
  }

  #say(message: MessageInitShape<typeof HouseholdMessageSchema>["message"]) {
    this.events.received(
      toBinary(HouseholdMessageSchema, create(HouseholdMessageSchema, { message })),
    );
  }
}

function spaceRow(
  seq: number,
  space: {
    id?: string;
    kind?: SpaceKind;
    ownerId?: string;
    name: string;
    calendarMemberId?: string;
    calendarState?: CalendarState;
    archived?: boolean;
    colour?: string;
    showDone?: boolean;
  },
): RowInit {
  const value = { id: newId(), kind: SpaceKind.SHARED, ...space };
  return { seq: BigInt(seq), row: { case: "space", value } };
}

function pageRow(
  seq: number,
  page: {
    id: string;
    kind?: PageKind;
    itemId?: string;
    width?: number;
    height?: number;
    guides?: string;
  },
): RowInit {
  const value = { kind: PageKind.DAY, ...a4Portrait, ...page };
  return { seq: BigInt(seq), row: { case: "page", value } };
}

function pageGoneRow(seq: number, id: string): RowInit {
  return { seq: BigInt(seq), row: { case: "deleted", value: { kind: RowKind.PAGE, id } } };
}

function itemRow(
  seq: number,
  item: {
    id: string;
    spaceId: string;
    title: string;
    date?: string;
    time?: string;
    repeat?: string;
    repeatFrom?: RepeatFrom;
    parentId?: string;
    position?: string;
  },
): RowInit {
  return { seq: BigInt(seq), row: { case: "item", value: { kind: ItemKind.TASK, ...item } } };
}

function lineRow(
  seq: number,
  line: { id: string; spaceId: string; markdown: string; parentId?: string; position?: string },
): RowInit {
  return { seq: BigInt(seq), row: { case: "listLine", value: { position: "V", ...line } } };
}

function lineGoneRow(seq: number, id: string): RowInit {
  return { seq: BigInt(seq), row: { case: "deleted", value: { kind: RowKind.LIST_LINE, id } } };
}

function linesOf(spaceId: string): string[] {
  return [...sync.getState().listLines.values()]
    .filter((line) => line.spaceId === spaceId)
    .sort(byPosition)
    .map(({ markdown }) => markdown);
}

function listOf(spaceId: string, parentId = ""): string[] {
  return [...sync.getState().items.values()]
    .filter((item) => item.spaceId === spaceId && item.parentId === parentId)
    .sort(byPosition)
    .map(({ id }) => id);
}

function stickerRow(
  seq: number,
  sticker: {
    id: string;
    pageId: string;
    itemId: string;
    x?: number;
    y?: number;
    placedAt?: number;
    kind?: StickerKind;
    occurrence?: string;
    height?: number;
  },
): RowInit {
  const { placedAt = 0, ...rest } = sticker;
  const value = {
    kind: StickerKind.TASK,
    x: 36,
    y: 48,
    placedAt: timestampFromMs(placedAt),
    ...rest,
  };
  return { seq: BigInt(seq), row: { case: "sticker", value } };
}

function completionRow(
  seq: number,
  completion: { id: string; itemId: string; doneBy: string; occurrence?: string },
): RowInit {
  return { seq: BigInt(seq), row: { case: "completion", value: completion } };
}

function debtStatementRow(
  seq: number,
  statement: { id: string; itemId: string; on: string; balance: bigint; rate?: number },
): RowInit {
  return { seq: BigInt(seq), row: { case: "debtStatement", value: statement } };
}

function onPages({ change }: Pick<Change, "change">): boolean {
  return (
    change.case === "pageCreate" ||
    change.case === "stickerPlace" ||
    change.case === "stickerMove" ||
    change.case === "stickerRemove"
  );
}

function memberRow(seq: number, member: { id: string; name: string }): RowInit {
  return { seq: BigInt(seq), row: { case: "member", value: member } };
}

const inbox = {
  id: "019a8f4e-5c00-7000-8000-0000000000a1",
  kind: SpaceKind.INBOX,
  ownerId: me,
  name: "",
};
const home = { id: "019a8f4e-5c00-7000-8000-0000000000a2", name: "Home" };

let connections: HouseholdEnd[];
let sync: HouseholdSync;

const connect: Connect = (events) => {
  const end = new HouseholdEnd(events);
  connections.push(end);
  return end;
};

class KeptChanges implements UnsentChanges {
  kept: KeptChange[] = [];
  load = async () => [...this.kept];
  keep = (changes: KeptChange[]) => {
    this.kept.push(...changes);
  };
  forget = (changeIds: string[]) => {
    this.kept = this.kept.filter(({ changeId }) => !changeIds.includes(changeId));
  };
}

function household(): HouseholdEnd {
  const end = connections.at(-1);
  if (!end) throw new Error("The device hasn't connected");
  return end;
}

function startUpToDate(rows: RowInit[] = [spaceRow(1, inbox), spaceRow(2, home)], seq = 2) {
  sync.start();
  household().welcome(seq);
  household().reply(rows, seq);
}

function nameIn({ change }: Change) {
  return change.case === "spaceCreate" || change.case === "spaceRename" ? change.value.name : null;
}

function names() {
  return sync
    .getState()
    .spaces.map(({ name, kind }) => (kind === SpaceKind.INBOX ? "Inbox" : name));
}

beforeEach(() => {
  vi.useFakeTimers();
  connections = [];
  sync = new HouseholdSync({ memberId: me, connect });
});

afterEach(() => {
  sync.stop();
  vi.useRealTimers();
});

describe("catching up", () => {
  it("connects when started, and pulls everything the first time", () => {
    sync.start();
    expect(sync.getState().status).toBe("connecting");

    household().welcome(2);

    expect(sync.getState().status).toBe("catching-up");
    expect(household().pulls()).toEqual([0]);
  });

  it("pulls again from each reply's cursor until the household says it's done", () => {
    sync.start();
    household().welcome(4);

    household().reply([spaceRow(1, inbox), spaceRow(2, home)], 2, false);
    household().reply([memberRow(4, { id: housemate, name: "Sam" })], 4, true);

    expect(household().pulls()).toEqual([0, 2]);
    expect(sync.getState()).toMatchObject({
      status: "up-to-date",
      members: [{ id: housemate, name: "Sam" }],
    });
    expect(names()).toEqual(["Inbox", "Home"]);
  });

  it("lists the Inbox, then personal spaces, then shared ones, each in the order they were made", () => {
    startUpToDate([
      spaceRow(1, { id: "019a8f4e-5c00-7000-8000-0000000000b3", name: "Later shared" }),
      spaceRow(2, { id: "019a8f4e-5c00-7000-8000-0000000000b2", name: "Shared" }),
      spaceRow(3, {
        id: "019a8f4e-5c00-7000-8000-0000000000b1",
        kind: SpaceKind.PERSONAL,
        ownerId: me,
        name: "Personal",
      }),
      spaceRow(4, inbox),
    ]);

    expect(names()).toEqual(["Inbox", "Personal", "Shared", "Later shared"]);
  });

  it("keeps the Budget space, its lines and its debts' statements apart from every other space's, and its items and their ticks with the others too, for its bills", () => {
    const budget = { id: "019a8f4e-5c00-7000-8000-0000000000b4", name: "Budget" };
    const rent = "019a8f4e-5c00-7000-8000-0000000000d1";
    const card = "019a8f4e-5c00-7000-8000-0000000000d2";
    const housing = "019a8f4e-5c00-7000-8000-0000000000d4";
    const statement = "019a8f4e-5c00-7000-8000-0000000000e1";
    const value = { id: rent, spaceId: budget.id, kind: ItemKind.BUDGET, title: "Rent" };
    const debt = { id: card, spaceId: budget.id, kind: ItemKind.BUDGET, title: "Credit card" };
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, { ...budget, kind: SpaceKind.BUDGET, colour: "ochre" }),
        { seq: 3n, row: { case: "item", value } },
        lineRow(4, { id: housing, spaceId: budget.id, markdown: "## Housing" }),
        completionRow(5, { id: newId(), itemId: rent, doneBy: me, occurrence: "2026-12-01" }),
        { seq: 6n, row: { case: "item", value: debt } },
        debtStatementRow(7, { id: statement, itemId: card, on: "2026-12-01", balance: 840000n }),
      ],
      7,
    );

    const state = sync.getState();
    const { spaces, archivedSpaces, budget: kept, items, listLines, completions } = state;
    expect([...spaces, ...archivedSpaces].map(({ name }) => name)).toEqual([""]);
    expect(kept?.space).toMatchObject({ id: budget.id, name: "Budget" });
    expect([...(kept?.items.keys() ?? [])]).toEqual([rent, card]);
    expect([...(kept?.listLines.keys() ?? [])]).toEqual([housing]);
    expect([...(kept?.debtStatements.keys() ?? [])]).toEqual([statement]);
    expect([...items.keys()]).toEqual([rent, card]);
    expect([listLines.size, state.debtStatements.size]).toEqual([0, 0]);
    expect([...completions.values()].map(({ itemId }) => itemId)).toEqual([rent]);
  });

  it("sends a heading typed in the Budget space's list with its section, and shows it at once", () => {
    const budget = { id: "019a8f4e-5c00-7000-8000-0000000000b4", name: "Budget" };
    const kids = "019a8f4e-5c00-7000-8000-0000000000d3";
    startUpToDate(
      [spaceRow(1, inbox), spaceRow(2, { ...budget, kind: SpaceKind.BUDGET, colour: "ochre" })],
      2,
    );

    sync.editList(budget.id, [
      {
        kind: "addLine",
        lineId: kids,
        parentId: "",
        position: "V",
        markdown: "## Kids",
        budgetKind: BudgetKind.EXPENSE,
      },
    ]);

    const [change] = household().lastPush().changes;
    expect(change?.change).toMatchObject({
      case: "listLineCreate",
      value: { lineId: kids, markdown: "## Kids", budgetKind: BudgetKind.EXPENSE },
    });
    expect(sync.getState().budget?.listLines.get(kids)).toMatchObject({
      markdown: "## Kids",
      budgetKind: BudgetKind.EXPENSE,
    });
    expect(sync.getState().listLines.size).toBe(0);
  });

  describe("a budget item's document", () => {
    const budget = { id: "019a8f4e-5c00-7000-8000-0000000000b4", name: "Budget" };
    const card = "019a8f4e-5c00-7000-8000-0000000000d2";
    const debt = {
      id: card,
      spaceId: budget.id,
      kind: ItemKind.BUDGET,
      title: "Credit card",
      budgetKind: BudgetKind.DEBT,
      amount: 25_000n,
      repeat: "FREQ=MONTHLY",
      repeatFrom: RepeatFrom.SCHEDULE,
      date: "2026-12-22",
      paidByHand: true,
    };
    const startWithDebt = (more: Partial<typeof debt> = {}) =>
      startUpToDate(
        [
          spaceRow(1, inbox),
          spaceRow(2, { ...budget, kind: SpaceKind.BUDGET, colour: "ochre" }),
          { seq: 3n, row: { case: "item", value: { ...debt, ...more } } },
        ],
        3,
      );
    const shown = () => sync.getState().items.get(card);

    it("changes an item's amount and who pays it, and shows each at once", () => {
      startWithDebt();

      sync.setAmount(card, 30_000n);
      sync.setPaidByHand(card, false, "2026-12-18");

      const sent = household()
        .pushes()
        .flatMap(({ changes }) => changes.map(({ change }) => change));
      expect(sent).toMatchObject([
        { case: "itemSetAmount", value: { itemId: card, amount: 30_000n } },
        { case: "itemSetPaidByHand", value: { itemId: card, paidByHand: false } },
      ]);
      expect(shown()).toMatchObject({ amount: 30_000n, paidByHand: false });
    });

    it("brings an automatic bill whose date has passed onto Today on its next due date once it's paid by hand, not overdue", () => {
      startWithDebt({ date: "2026-10-22", paidByHand: false });
      const today = "2026-12-18";

      sync.setPaidByHand(card, true, today);

      expect(
        household()
          .lastPush()
          .changes.map(({ change }) => change),
      ).toMatchObject([
        { case: "itemSetDate", value: { itemId: card, date: "2026-12-22" } },
        { case: "itemSetPaidByHand", value: { itemId: card, paidByHand: true } },
      ]);
      const state = sync.getState();
      const spaces = daySpaces(state);
      const none = new Set<string>();
      expect(todayList(today, spaces, state.items.values(), none)).toEqual([]);
      const onItsDay = dayList("2026-12-22", today, spaces, state.items.values(), none);
      expect(onItsDay.map(({ id }) => id)).toEqual([card]);
    });

    it("makes a bill paid automatically paid by hand on a due date still to come, keeping it", () => {
      startWithDebt({ paidByHand: false });

      sync.setPaidByHand(card, true, "2026-12-18");

      expect(
        household()
          .lastPush()
          .changes.map(({ change }) => change),
      ).toMatchObject([{ case: "itemSetPaidByHand", value: { itemId: card, paidByHand: true } }]);
      expect(shown()).toMatchObject({ date: "2026-12-22", paidByHand: true });
    });

    it("changes how often an item comes, on its schedule, and when it's next due with it", () => {
      startWithDebt();

      sync.setBudgetRepeat(card, { frequency: "weekly", interval: 2, days: [] }, "2026-12-15");

      expect(
        household()
          .lastPush()
          .changes.map(({ change }) => change),
      ).toMatchObject([
        { case: "itemSetDate", value: { itemId: card, date: "2026-12-15" } },
        {
          case: "itemSetRepeat",
          value: {
            itemId: card,
            repeat: "FREQ=WEEKLY;INTERVAL=2",
            repeatFrom: RepeatFrom.SCHEDULE,
          },
        },
      ]);
      expect(shown()).toMatchObject({
        date: "2026-12-15",
        repeat: "FREQ=WEEKLY;INTERVAL=2",
        repeatFrom: RepeatFrom.SCHEDULE,
      });
    });

    it("changes how often an item comes, from its own dates, and when it's next due with it", () => {
      startWithDebt();

      sync.setBudgetDate(card, "2026-12-07", {
        frequency: "monthly",
        interval: 1,
        on: { days: [7, 22] },
      });

      expect(
        household()
          .lastPush()
          .changes.map(({ change }) => change.case),
      ).toEqual(["itemSetDate", "itemSetRepeat"]);
      expect(shown()).toMatchObject({
        date: "2026-12-07",
        repeat: "FREQ=MONTHLY;BYMONTHDAY=7,22",
        repeatFrom: RepeatFrom.SCHEDULE,
      });
    });

    it("turns an item into a Budget, which comes monthly with no due date and isn't paid by hand", () => {
      startWithDebt();
      sync.setBudgetRepeat(card, { frequency: "weekly", interval: 2, days: [] });

      sync.setBudgetKind(card, BudgetKind.BUDGET);

      expect(household().lastPush().changes[0]?.change).toMatchObject({
        case: "itemSetBudgetKind",
        value: { itemId: card, budgetKind: BudgetKind.BUDGET, date: "" },
      });
      expect(shown()).toMatchObject({
        budgetKind: BudgetKind.BUDGET,
        date: "",
        repeat: "FREQ=MONTHLY",
        paidByHand: false,
      });
    });

    it("turns a Budget into another kind, due on the day it's given", () => {
      startWithDebt();
      sync.setBudgetKind(card, BudgetKind.BUDGET);

      sync.setBudgetKind(card, BudgetKind.EXPENSE, "2026-12-18");

      expect(shown()).toMatchObject({ budgetKind: BudgetKind.EXPENSE, date: "2026-12-18" });
    });

    it("sets a debt's balance and rate from a statement, and keeps it with the Budget at once", () => {
      startWithDebt();

      sync.setDebtStatement(card, { on: "2026-12-01", balance: 840_000n, rate: 1990 });

      const [change] = household().lastPush().changes;
      expect(change?.change).toMatchObject({
        case: "debtSetStatement",
        value: { itemId: card, on: "2026-12-01", balance: 840_000n, rate: 1990 },
      });
      const kept = [...(sync.getState().budget?.debtStatements.values() ?? [])];
      expect(kept).toEqual([
        expect.objectContaining({
          itemId: card,
          on: "2026-12-01",
          balance: 840_000n,
          rate: 1990,
          setBy: me,
        }),
      ]);
    });

    it("deletes a statement, so the Budget no longer keeps it", () => {
      startWithDebt();
      sync.setDebtStatement(card, { on: "2026-12-01", balance: 840_000n, rate: 1990 });
      const [set] = sync.getState().budget?.debtStatements.keys() ?? [];
      if (!set) throw new Error("No statement");

      sync.deleteDebtStatement(set);

      expect(household().lastPush().changes[0]?.change).toEqual({
        case: "debtDeleteStatement",
        value: expect.objectContaining({ statementId: set }),
      });
      expect([...(sync.getState().budget?.debtStatements.values() ?? [])]).toEqual([]);
    });

    it("keeps the rate before when a statement gives none", () => {
      startWithDebt();

      sync.setDebtStatement(card, { on: "2026-12-18", balance: 820_000n });

      const [change] = household().lastPush().changes;
      expect(change?.change.case === "debtSetStatement" && change.change.value.rate).toBe(
        undefined,
      );
    });
  });

  describe("adding a budget item with the capture", () => {
    const budget = { id: "019a8f4e-5c00-7000-8000-0000000000b4", name: "Budget" };
    const startWithBudget = () =>
      startUpToDate(
        [spaceRow(1, inbox), spaceRow(2, { ...budget, kind: SpaceKind.BUDGET, colour: "ochre" })],
        2,
      );
    const sent = () =>
      household()
        .lastPush()
        .changes.map(({ change }) => change);
    const weekly: RepeatRule = { frequency: "weekly", interval: 1, days: [] };

    it("adds an expense with its amount, how often it comes, when it's next due and who pays it, shown in the Budget at once", () => {
      startWithBudget();

      const itemId = sync.addBudgetItem(budget.id, " Groceries ", {
        budgetKind: BudgetKind.EXPENSE,
        amount: 15_000n,
        repeat: weekly,
        date: "2026-12-21",
        paidByHand: true,
      });

      expect(sent()).toMatchObject([
        {
          case: "itemCreate",
          value: {
            itemId,
            kind: ItemKind.BUDGET,
            spaceId: budget.id,
            title: "Groceries",
            budgetKind: BudgetKind.EXPENSE,
            amount: 15_000n,
            repeat: "FREQ=WEEKLY",
            date: "2026-12-21",
            paidByHand: true,
          },
        },
      ]);
      expect(sync.getState().budget?.items.get(itemId)).toMatchObject({
        title: "Groceries",
        budgetKind: BudgetKind.EXPENSE,
        amount: 15_000n,
        repeat: "FREQ=WEEKLY",
        repeatFrom: RepeatFrom.SCHEDULE,
        date: "2026-12-21",
        paidByHand: true,
      });
    });

    it("adds a Budget monthly with no due date, and Income paid automatically, whatever they're given", () => {
      startWithBudget();

      const limit = sync.addBudgetItem(budget.id, "Eating out", {
        budgetKind: BudgetKind.BUDGET,
        amount: 20_000n,
        repeat: weekly,
        date: "2026-12-21",
        paidByHand: true,
      });
      const pay = sync.addBudgetItem(budget.id, "Pay", {
        budgetKind: BudgetKind.INCOME,
        amount: 400_000n,
        repeat: { frequency: "monthly", interval: 1, on: null },
        date: "2026-12-28",
        paidByHand: true,
      });

      const { items } = sync.getState();
      expect(items.get(limit)).toMatchObject({
        repeat: "FREQ=MONTHLY",
        date: "",
        paidByHand: false,
      });
      expect(items.get(pay)).toMatchObject({ date: "2026-12-28", paidByHand: false });
    });

    it("sets a balance only on a debt", () => {
      startWithBudget();

      sync.addBudgetItem(budget.id, "Rent", {
        budgetKind: BudgetKind.EXPENSE,
        amount: 210_000n,
        repeat: { frequency: "monthly", interval: 1, on: null },
        date: "2027-01-01",
        paidByHand: true,
        statement: { on: "2026-12-18", balance: 1_200_000n },
      });

      expect(sent().map(({ case: kind }) => kind)).toEqual(["itemCreate"]);
      expect(sync.getState().budget?.debtStatements.size).toBe(0);
    });

    it("adds a debt with its balance, an item among its kind's lines and its words in one action", () => {
      startWithBudget();

      const itemId = sync.addBudgetItem(budget.id, "Car loan", {
        budgetKind: BudgetKind.DEBT,
        amount: 38_000n,
        repeat: { frequency: "monthly", interval: 1, on: null },
        date: "2027-01-05",
        paidByHand: false,
        words: "From the joint account\n\n Ends in 2029 ",
        position: "Vk",
        statement: { on: "2026-12-18", balance: 1_200_000n, rate: 690 },
      });

      const changes = household().lastPush().changes;
      expect(new Set(changes.map(({ actionId }) => actionId)).size).toBe(1);
      expect(changes.map(({ change }) => change)).toMatchObject([
        { case: "itemCreate", value: { itemId } },
        { case: "itemSetPosition", value: { itemId, position: "Vk" } },
        { case: "listLineCreate", value: { parentId: itemId, markdown: "From the joint account" } },
        { case: "listLineCreate", value: { parentId: itemId, markdown: "Ends in 2029" } },
        {
          case: "debtSetStatement",
          value: { itemId, on: "2026-12-18", balance: 1_200_000n, rate: 690 },
        },
      ]);
      const state = sync.getState().budget;
      expect(state?.items.get(itemId)?.position).toBe("Vk");
      expect([...(state?.debtStatements.values() ?? [])]).toEqual([
        expect.objectContaining({ itemId, balance: 1_200_000n, rate: 690 }),
      ]);
    });
  });

  describe("the Budget space's drafts", () => {
    const budget = { id: "019a8f4e-5c00-7000-8000-0000000000b4", name: "Budget" };
    const rent = "019a8f4e-5c00-7000-8000-0000000000d1";
    const card = "019a8f4e-5c00-7000-8000-0000000000d2";
    const gym = "019a8f4e-5c00-7000-8000-0000000000d3";
    const notes = "019a8f4e-5c00-7000-8000-0000000000e1";
    const bill = (id: string, title: string, budgetKind = BudgetKind.EXPENSE) => ({
      id,
      spaceId: budget.id,
      kind: ItemKind.BUDGET,
      title,
      budgetKind,
      amount: 100_000n,
      repeat: "FREQ=MONTHLY",
      repeatFrom: RepeatFrom.SCHEDULE,
      date: "2026-12-22",
      paidByHand: true,
    });
    const startWithBills = (more: RowInit[] = []) =>
      startUpToDate(
        [
          spaceRow(1, inbox),
          spaceRow(2, { ...budget, kind: SpaceKind.BUDGET, colour: "ochre" }),
          { seq: 3n, row: { case: "item", value: bill(rent, "Rent") } },
          { seq: 4n, row: { case: "item", value: bill(card, "Credit card", BudgetKind.DEBT) } },
          ...more,
        ],
        4 + more.length,
      );
    const kept = () => {
      const state = sync.getState().budget;
      if (!state) throw new Error("No Budget space");
      return state;
    };
    const sent = () =>
      household()
        .lastPush()
        .changes.map(({ change }) => change);
    const edit = (targetId: string, fields: { amount?: bigint; title?: string }) => ({
      targetId,
      target: BudgetDraftTarget.ITEM,
      change: BudgetDraftChangeKind.EDIT,
      fields: { case: "item" as const, value: fields },
    });
    const remove = (targetId: string) => ({
      targetId,
      target: BudgetDraftTarget.ITEM,
      change: BudgetDraftChangeKind.REMOVE,
    });
    const addGym = {
      targetId: gym,
      target: BudgetDraftTarget.ITEM,
      change: BudgetDraftChangeKind.ADD,
      fields: {
        case: "item" as const,
        value: { title: "Gym", budgetKind: BudgetKind.SUBSCRIPTION, amount: 4_000n },
      },
    };
    const changesOf = (draftId: string) =>
      [...kept().draftChanges.values()].filter((change) => change.draftId === draftId);

    it("keeps the household's drafts, their changes and its earlier plans with the Budget", () => {
      startWithBills([
        {
          seq: 5n,
          row: { case: "budgetDraft", value: { id: "draft", name: "Cheaper", madeBy: housemate } },
        },
        {
          seq: 6n,
          row: {
            case: "budgetDraftChange",
            value: {
              id: "change",
              draftId: "draft",
              targetId: rent,
              target: BudgetDraftTarget.ITEM,
              change: BudgetDraftChangeKind.REMOVE,
            },
          },
        },
        { seq: 7n, row: { case: "budgetVersion", value: { id: "version", draftName: "Move" } } },
      ]);

      expect(kept().drafts.get("draft")).toMatchObject({ name: "Cheaper", madeBy: housemate });
      expect(kept().draftChanges.get("change")).toMatchObject({ targetId: rent });
      expect(kept().versions.get("version")).toMatchObject({ draftName: "Move" });
    });

    it("opens a draft with its name trimmed and no changes, and shows it at once", () => {
      startWithBills();

      const draftId = sync.createDraft("  Move to Lyon ");

      expect(sent()).toMatchObject([
        { case: "draftCreate", value: { draftId, name: "Move to Lyon" } },
      ]);
      expect(kept().drafts.get(draftId)).toMatchObject({ name: "Move to Lyon", madeBy: me });
      expect(changesOf(draftId)).toEqual([]);
    });

    it("sends nothing for a draft change that changes nothing", () => {
      startWithBills();
      const draftId = sync.createDraft("Cheaper");
      const pushed = household().pushes().length;

      sync.changeDraft(draftId, [], "changing the list");

      expect(household().pushes()).toHaveLength(pushed);
    });

    it("says why a draft can't have a name", () => {
      startWithBills();

      expect(sync.draftNameProblem("   ")).not.toBeNull();
      expect(sync.draftNameProblem("Cheaper")).toBeNull();
    });

    it("renames a draft, and throws one away with its changes", () => {
      startWithBills();
      const draftId = sync.createDraft("Cheaper");
      sync.changeDraft(draftId, [remove(rent)], "taking out “Rent”");

      sync.renameDraft(draftId, "Much cheaper");
      expect(kept().drafts.get(draftId)?.name).toBe("Much cheaper");
      sync.discardDraft(draftId);

      expect(sent()).toMatchObject([{ case: "draftDiscard", value: { draftId } }]);
      expect(kept().drafts.has(draftId)).toBe(false);
      expect(changesOf(draftId)).toEqual([]);
    });

    it("makes changes in a draft as one action, each item's edits merged, leaving the plan as it is", () => {
      startWithBills();
      const draftId = sync.createDraft("Cheaper");

      sync.changeDraft(
        draftId,
        [edit(rent, { amount: 90_000n }), edit(card, { title: "Card" })],
        "changing the list",
      );
      sync.changeDraft(draftId, [edit(rent, { title: "Rent, new flat" })], "renaming “Rent”");

      expect(
        household()
          .pushes()
          .at(-2)
          ?.changes.map(({ change }) => change),
      ).toMatchObject([
        { case: "draftChange", value: { draftId, targetId: rent } },
        { case: "draftChange", value: { draftId, targetId: card } },
      ]);
      const [rentChange] = changesOf(draftId).filter(({ targetId }) => targetId === rent);
      expect(changesOf(draftId)).toHaveLength(2);
      expect(rentChange?.fields).toMatchObject({
        case: "item",
        value: { amount: 90_000n, title: "Rent, new flat" },
      });
      expect(kept().items.get(rent)).toMatchObject({ title: "Rent", amount: 100_000n });
    });

    it("takes back an item the draft adds when it takes it out, with the lines under it", () => {
      startWithBills();
      const draftId = sync.createDraft("Gym");
      const line = {
        targetId: notes,
        target: BudgetDraftTarget.LINE,
        change: BudgetDraftChangeKind.ADD,
        fields: { case: "line" as const, value: { markdown: "Near work", parentId: gym } },
      };
      sync.changeDraft(draftId, [addGym, line], "adding “Gym”");

      sync.changeDraft(draftId, [remove(gym)], "taking out “Gym”");

      expect(changesOf(draftId)).toEqual([]);
    });

    it("leaves an item the draft takes out as it is when the draft edits it", () => {
      startWithBills();
      const draftId = sync.createDraft("Cheaper");
      sync.changeDraft(draftId, [remove(rent)], "taking out “Rent”");

      sync.changeDraft(draftId, [edit(rent, { amount: 1n })], "changing “Rent”");

      expect(changesOf(draftId)).toMatchObject([
        { targetId: rent, change: BudgetDraftChangeKind.REMOVE },
      ]);
    });

    it("takes back what a draft does to one item", () => {
      startWithBills();
      const draftId = sync.createDraft("Cheaper");
      sync.changeDraft(draftId, [remove(rent), edit(card, { amount: 1n })], "changing the list");

      sync.undoDraftChange(draftId, rent);

      expect(sent()).toMatchObject([
        { case: "draftUndoChange", value: { draftId, targetId: rent } },
      ]);
      expect(changesOf(draftId)).toMatchObject([{ targetId: card }]);
    });

    it("takes back only the statement a draft sets, and a change that sets nothing else", () => {
      startWithBills();
      const draftId = sync.createDraft("Cheaper");
      const statement = { on: "2026-12-01", balance: 1n };
      sync.changeDraft(
        draftId,
        [{ ...edit(card, {}), fields: { case: "item", value: { amount: 1n, statement } } }],
        "changing “Credit card”",
      );
      const other = sync.createDraft("Leaner");
      sync.changeDraft(
        other,
        [{ ...edit(card, {}), fields: { case: "item", value: { statement } } }],
        "setting the balance of “Credit card”",
      );

      sync.undoDraftStatement(draftId, card);
      sync.undoDraftStatement(other, card);

      expect(sent()).toMatchObject([
        { case: "draftUndoStatement", value: { draftId: other, itemId: card } },
      ]);
      const [kept] = changesOf(draftId);
      expect(kept?.fields).toMatchObject({ case: "item", value: { amount: 1n } });
      expect(kept?.fields.case === "item" && kept.fields.value.statement).toBeUndefined();
      expect(changesOf(other)).toEqual([]);
    });

    it("makes a draft the plan: its items added, changed and taken out, at once, and closes it", () => {
      startWithBills();
      const draftId = sync.createDraft("Cheaper");
      sync.changeDraft(
        draftId,
        [
          addGym,
          remove(card),
          edit(rent, { amount: 90_000n }),
          {
            ...edit(card, {}),
            fields: { case: "item", value: { statement: { on: "2026-12-01", balance: 1n } } },
          },
        ],
        "changing the list",
      );

      sync.applyDraft(draftId);

      expect(sent()).toMatchObject([{ case: "draftApply", value: { draftId } }]);
      expect(kept().items.get(rent)?.amount).toBe(90_000n);
      expect(kept().items.get(gym)).toMatchObject({ title: "Gym", spaceId: budget.id });
      expect(kept().items.has(card)).toBe(false);
      expect(kept().drafts.get(draftId)?.closedAt).toBeDefined();
    });

    it("makes a draft the plan as of today, moving on a bill it makes paid by hand", () => {
      const water = "019a8f4e-5c00-7000-8000-0000000000d4";
      const weekly = { repeat: "FREQ=WEEKLY", date: "2026-12-01", paidByHand: false };
      startWithBills([
        { seq: 5n, row: { case: "item", value: { ...bill(water, "Water"), ...weekly } } },
      ]);
      const draftId = sync.createDraft("By hand");
      sync.changeDraft(
        draftId,
        [
          {
            ...edit(water, {}),
            fields: { case: "item", value: { paidByHand: true, date: "2026-12-22" } },
          },
          {
            ...addGym,
            fields: {
              case: "item",
              value: { ...addGym.fields.value, ...weekly, date: "2026-12-22", paidByHand: true },
            },
          },
        ],
        "paying “Water” by hand",
      );
      vi.setSystemTime(Date.UTC(2027, 0, 10, 12));

      sync.applyDraft(draftId);

      expect(sent()).toMatchObject([{ case: "draftApply", value: { draftId, on: "2027-01-10" } }]);
      expect(kept().items.get(water)).toMatchObject({ paidByHand: true, date: "2027-01-12" });
      expect(kept().items.get(gym)?.date).toBe("2026-12-22");
    });

    it("makes a Debt's balance from a draft made the plan its latest statement", () => {
      startWithBills();
      const draftId = sync.createDraft("Paid down");
      sync.changeDraft(
        draftId,
        [
          {
            ...edit(card, {}),
            fields: { case: "item", value: { statement: { on: "2026-12-01", balance: 5_000n } } },
          },
        ],
        "setting the balance of “Credit card”",
      );

      sync.applyDraft(draftId);

      expect([...kept().debtStatements.values()]).toEqual([
        expect.objectContaining({ itemId: card, on: "2026-12-01", balance: 5_000n, setBy: me }),
      ]);
    });

    it("opens a draft that puts an earlier plan back, as of today", () => {
      const earlier = {
        id: "version",
        draftName: "Cheaper",
        plan: { items: [bill(rent, "Rent"), bill(gym, "Gym", BudgetKind.SUBSCRIPTION)] },
      };
      startWithBills([{ seq: 5n, row: { case: "budgetVersion", value: earlier } }]);

      const draftId = sync.draftFromVersion("version", "Before “Cheaper”");

      expect(sent()).toMatchObject([
        {
          case: "draftFromVersion",
          value: { draftId, versionId: "version", name: "Before “Cheaper”", on: localToday() },
        },
      ]);
      expect(kept().drafts.get(draftId)?.name).toBe("Before “Cheaper”");
      const changes = changesOf(draftId);
      expect(changes).toHaveLength(2);
      expect(changes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            change: BudgetDraftChangeKind.ADD,
            fields: { case: "item", value: expect.objectContaining({ title: "Gym" }) },
          }),
          expect.objectContaining({ targetId: card, change: BudgetDraftChangeKind.REMOVE }),
        ]),
      );
    });
  });

  it("keeps the newer of two versions of a row, whichever arrives first", () => {
    sync.start();
    household().welcome(9);
    household().update(spaceRow(9, { ...home, name: "Newer" }));

    household().reply([spaceRow(5, { ...home, name: "Older" })], 9);

    expect(names()).toEqual(["Newer"]);
  });

  it("drops a deleted row, and keeps it dropped when an older version arrives", () => {
    startUpToDate();

    household().update({
      seq: 5n,
      row: { case: "deleted", value: { kind: RowKind.SPACE, id: home.id } },
    });
    household().update(spaceRow(3, home));

    expect(names()).toEqual(["Inbox"]);
  });

  it("applies what others change as the household sends it", () => {
    startUpToDate();

    household().update(spaceRow(3, { ...home, name: "Our home" }));

    expect(names()).toEqual(["Inbox", "Our home"]);
  });
});

describe("pages", () => {
  it("keeps the pages the household sends, by id, with the size each was made with", () => {
    startUpToDate([spaceRow(1, inbox), pageRow(2, { id: "day:2026-11-17" })]);

    household().update(pageRow(3, { id: "day:2026-11-18", ...weekPageSize }));

    const { pages } = sync.getState();
    expect([...pages.keys()]).toEqual(["day:2026-11-17", "day:2026-11-18"]);
    expect(pages.get("day:2026-11-17")).toMatchObject(a4Portrait);
    expect(pages.get("day:2026-11-18")).toMatchObject(weekPageSize);
  });

  it("drops a deleted page", () => {
    startUpToDate([pageRow(1, { id: "day:2026-11-17" })], 1);

    household().update({
      seq: 2n,
      row: { case: "deleted", value: { kind: RowKind.PAGE, id: "day:2026-11-17" } },
    });

    expect(sync.getState().pages.size).toBe(0);
  });
});

describe("a space's list lines", () => {
  const heading = "019a8f4e-5c00-7000-8000-0000000000c1";
  const seeds = "019a8f4e-5c00-7000-8000-0000000000c2";

  it("keeps the lines the household sends, by id, and drops a deleted one", () => {
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, home),
        lineRow(3, { id: heading, spaceId: home.id, markdown: "# Spring", position: "U" }),
      ],
      3,
    );

    household().update(lineRow(4, { id: seeds, spaceId: home.id, markdown: "Seeds to buy" }));
    expect(linesOf(home.id)).toEqual(["# Spring", "Seeds to buy"]);
    expect(sync.getState().listLines.get(seeds)).toMatchObject({ position: "V", parentId: "" });

    household().update(lineGoneRow(5, heading));
    expect(linesOf(home.id)).toEqual(["Seeds to buy"]);
  });

  it("holds a line turned into a task as the task, in its place, and back again", () => {
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, home),
        lineRow(3, { id: seeds, spaceId: home.id, markdown: "Seeds to buy" }),
      ],
      3,
    );

    household().update(
      lineGoneRow(4, seeds),
      itemRow(4, { id: seeds, spaceId: home.id, title: "Seeds to buy", position: "V" }),
    );
    expect(linesOf(home.id)).toEqual([]);
    expect(listOf(home.id)).toEqual([seeds]);

    household().update(
      { seq: 5n, row: { case: "deleted", value: { kind: RowKind.ITEM, id: seeds } } },
      lineRow(5, { id: seeds, spaceId: home.id, markdown: "Seeds to buy" }),
    );
    expect(listOf(home.id)).toEqual([]);
    expect(linesOf(home.id)).toEqual(["Seeds to buy"]);
  });

  it("sends a list's lines and tasks changed together as one action, shown before it's committed", () => {
    const paint = "019a8f4e-5c00-7000-8000-0000000000c3";
    const brushes = "019a8f4e-5c00-7000-8000-0000000000c4";
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, home),
        lineRow(3, { id: heading, spaceId: home.id, markdown: "# Spring", position: "U" }),
        lineRow(4, { id: seeds, spaceId: home.id, markdown: "Seeds to buy", position: "W" }),
      ],
      4,
    );

    sync.editList(home.id, [
      { kind: "editLine", lineId: heading, markdown: "## Spring" },
      { kind: "lineToTask", lineId: seeds, title: "Seeds to buy" },
      { kind: "addTask", itemId: paint, parentId: "", position: "X", title: " Paint " },
      { kind: "addTask", itemId: brushes, parentId: paint, position: "V", title: "Brushes" },
      { kind: "placeItem", itemId: seeds, parentId: paint, position: "U" },
    ]);

    const actions = new Set(
      household()
        .lastPush()
        .changes.map(({ actionId }) => actionId),
    );
    expect([...actions]).toEqual([expect.stringMatching(/.+/)]);
    expect(linesOf(home.id)).toEqual(["## Spring"]);
    expect(listOf(home.id)).toEqual([paint]);
    expect(listOf(home.id, paint)).toEqual([seeds, brushes]);
    expect(sync.getState().items.get(paint)?.title).toBe("Paint");
  });

  it("adds a task typed under a task with no page for it, and under a note on the note's first page", () => {
    const paint = "019a8f4e-5c00-7000-8000-0000000000c3";
    const brushes = "019a8f4e-5c00-7000-8000-0000000000c4";
    const plans = "019a8f4e-5c00-7000-8000-0000000000c5";
    const tins = "019a8f4e-5c00-7000-8000-0000000000c6";
    const note = { id: plans, spaceId: home.id, title: "Plans", position: "W" };
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, home),
        itemRow(3, { id: paint, spaceId: home.id, title: "Paint", position: "V" }),
        { seq: 4n, row: { case: "item", value: { kind: ItemKind.NOTE, ...note } } },
      ],
      4,
    );

    sync.editList(home.id, [
      { kind: "addTask", itemId: brushes, parentId: paint, position: "V", title: "Brushes" },
      { kind: "addTask", itemId: tins, parentId: plans, position: "V", title: "Tins" },
    ]);

    expect(listOf(home.id, paint)).toEqual([brushes]);
    expect(listOf(home.id, plans)).toEqual([tins]);
    const stuck = [...sync.getState().stickers.values()];
    expect(stuck.map(({ pageId, itemId }) => [pageId, itemId])).toEqual([
      [itemPageId(plans), tins],
    ]);
    expect(sync.getState().pages.has(itemPageId(paint))).toBe(false);
  });

  it("moves the lines under a task with it into another space, and deletes them with it", () => {
    const paint = "019a8f4e-5c00-7000-8000-0000000000c3";
    const garden = { id: "019a8f4e-5c00-7000-8000-0000000000a3", name: "Garden" };
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, home),
        spaceRow(3, garden),
        itemRow(4, { id: paint, spaceId: home.id, title: "Paint", position: "V" }),
        lineRow(5, { id: seeds, spaceId: home.id, markdown: "Seeds", parentId: paint }),
      ],
      5,
    );

    sync.moveTask(paint, garden.id);
    expect(sync.getState().listLines.get(seeds)?.spaceId).toBe(garden.id);

    sync.deleteTask(paint);
    expect(sync.getState().listLines.has(seeds)).toBe(false);
  });

  it("turns a task with nothing to lose back into a line in its place", () => {
    const paint = "019a8f4e-5c00-7000-8000-0000000000c3";
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, home),
        itemRow(3, { id: paint, spaceId: home.id, title: "Paint", position: "X" }),
      ],
      3,
    );

    sync.editList(home.id, [{ kind: "taskToLine", itemId: paint, markdown: "Paint" }]);

    expect(listOf(home.id)).toEqual([]);
    expect(sync.getState().listLines.get(paint)).toMatchObject({
      markdown: "Paint",
      position: "X",
      parentId: "",
    });
    expect(
      household()
        .lastPush()
        .changes.map(({ change }) => change),
    ).toEqual([
      {
        case: "taskToListLine",
        value: expect.objectContaining({ itemId: paint, markdown: "Paint" }),
      },
    ]);
  });
});

describe("Google Calendar", () => {
  const connected = (seq: number, state = GoogleConnectionState.CONNECTED): RowInit => ({
    seq: BigInt(seq),
    row: { case: "googleConnection", value: { memberId: me, state } },
  });

  it("knows whether the member is connected, and when their access needs reconnecting", () => {
    startUpToDate();
    const before = sync.getState().googleConnection;

    household().update(connected(3));
    const after = sync.getState().googleConnection;
    household().update(connected(4, GoogleConnectionState.NEEDS_RECONNECTING));

    expect(before).toBeNull();
    expect(after?.state).toBe(GoogleConnectionState.CONNECTED);
    expect(sync.getState().googleConnection?.state).toBe(GoogleConnectionState.NEEDS_RECONNECTING);
  });

  it("forgets the connection once the member disconnects", () => {
    startUpToDate([spaceRow(1, inbox), connected(2)]);

    household().update({
      seq: 3n,
      row: { case: "deleted", value: { kind: RowKind.GOOGLE_CONNECTION, id: me } },
    });

    expect(sync.getState().googleConnection).toBeNull();
  });

  it("holds the member's other calendars and their events, and lets go of those hidden", () => {
    startUpToDate();
    const calendarId = "019a8f4e-5c00-7000-8000-0000000000c1";
    const eventId = "019a8f4e-5c00-7000-8000-0000000000e1";

    household().update(
      {
        seq: 3n,
        row: { case: "otherCalendar", value: { id: calendarId, memberId: me, name: "Work" } },
      },
      {
        seq: 4n,
        row: {
          case: "otherEvent",
          value: {
            id: eventId,
            calendarId,
            title: "Standup",
            startsOn: "2026-12-14",
            endsOn: "2026-12-14",
          },
        },
      },
    );
    const shown = sync.getState();
    household().update(
      { seq: 5n, row: { case: "deleted", value: { kind: RowKind.OTHER_EVENT, id: eventId } } },
      {
        seq: 5n,
        row: { case: "deleted", value: { kind: RowKind.OTHER_CALENDAR, id: calendarId } },
      },
    );

    expect(shown.otherCalendars.get(calendarId)?.name).toBe("Work");
    expect(shown.otherEvents.get(eventId)?.title).toBe("Standup");
    expect(sync.getState().otherCalendars.size).toBe(0);
    expect(sync.getState().otherEvents.size).toBe(0);
  });

  it("keeps where each space's calendar stands", () => {
    startUpToDate();

    household().update(
      spaceRow(3, { ...home, calendarMemberId: me, calendarState: CalendarState.PAUSED }),
    );

    expect(sync.getState().spaces.find(({ id }) => id === home.id)).toMatchObject({
      calendarMemberId: me,
      calendarState: CalendarState.PAUSED,
    });
  });
});

describe("changing things", () => {
  it("shows a new space at once, and keeps it once the household commits it", () => {
    startUpToDate();

    const spaceId = sync.createSpace(SpaceKind.SHARED, "Garden");

    expect(names()).toEqual(["Inbox", "Home", "Garden"]);
    expect(sync.getState().unsaved).toBe(1);
    const push = household().lastPush();
    expect(push.changes.map(({ change }) => change.case === "spaceCreate" && change.value)).toEqual(
      [expect.objectContaining({ spaceId, kind: SpaceKind.SHARED, name: "Garden" })],
    );

    household().update(spaceRow(3, { id: spaceId, name: "Garden" }));
    household().commit(push);

    expect(names()).toEqual(["Inbox", "Home", "Garden"]);
    expect(sync.getState().unsaved).toBe(0);
  });

  it("makes a new personal space the member's own", () => {
    startUpToDate();

    const spaceId = sync.createSpace(SpaceKind.PERSONAL, "Work");

    expect(sync.getState().spaces).toContainEqual(
      expect.objectContaining({ id: spaceId, kind: SpaceKind.PERSONAL, ownerId: me, name: "Work" }),
    );
  });

  it("says when each change was made, with an id of its own", () => {
    vi.setSystemTime(Date.UTC(2026, 10, 16, 9));
    startUpToDate();

    sync.renameSpace(home.id, "Our home");
    sync.renameSpace(home.id, "Home sweet home");

    const changes = household()
      .pushes()
      .flatMap(({ changes }) => changes);
    expect(changes.map(({ at }) => Number(at?.seconds) * 1000)).toEqual([
      Date.UTC(2026, 10, 16, 9),
      Date.UTC(2026, 10, 16, 9),
    ]);
    expect(new Set(changes.map(({ changeId }) => changeId)).size).toBe(2);
  });

  it("gives the changes of one action an action id of their own, and a change alone none", () => {
    startUpToDate();

    sync.renameSpace(home.id, "Our home");
    sync.addTask(home.id, "Water the plants", { date: "2026-11-20", time: 9 * 60 });
    sync.addTask(home.id, "Feed the cat", { date: "2026-11-20", time: 9 * 60 });

    const [renamed, watered, fed] = household()
      .pushes()
      .map(({ changes }) => new Set(changes.map(({ actionId }) => actionId)));
    expect(renamed).toEqual(new Set([""]));
    expect(watered?.size).toBe(1);
    expect(fed?.size).toBe(1);
    expect([...(watered ?? [])][0]).not.toBe("");
    expect([...(watered ?? [])][0]).not.toBe([...(fed ?? [])][0]);
  });

  it("undoes a change the household refuses, and says it couldn't be saved", () => {
    startUpToDate();
    sync.renameSpace(home.id, "Our home");
    const push = household().lastPush();
    const changeId = push.changes[0]?.changeId ?? "";

    household().commit(push, { [changeId]: "There's no such space." });

    expect(names()).toEqual(["Inbox", "Home"]);
    expect(sync.getState()).toMatchObject({
      unsaved: 0,
      problems: ["Couldn't save renaming a space to “Our home”: There's no such space."],
    });
  });

  it("says once for each refused action, and for each refused change made alone", () => {
    startUpToDate();
    household().closeWith(1006);
    sync.renameSpace(home.id, "Our home");
    sync.renameSpace(home.id, "Our house");
    sync.addTask(home.id, "Water the plants", { date: "2026-11-20", time: 9 * 60 });
    sync.addTask(home.id, "Feed the cat", { date: "2026-11-20", time: 9 * 60 });
    vi.advanceTimersByTime(1000);
    household().welcome(2);
    const push = household().lastPush();

    const refused = Object.fromEntries(push.changes.map(({ changeId }) => [changeId, "No."]));
    household().commit(push, refused);

    expect(sync.getState().problems).toEqual([
      "Couldn't save renaming a space to “Our home”: No.",
      "Couldn't save renaming a space to “Our house”: No.",
      "Couldn't save adding “Water the plants”: No.",
      "Couldn't save adding “Feed the cat”: No.",
    ]);
  });

  it("names an untitled note by its day in the changes it couldn't save", () => {
    startUpToDate();
    household().closeWith(1006);
    const noteId = sync.addNote(home.id, "");
    sync.addNotePage(noteId);
    sync.setTitle(noteId, "");
    vi.advanceTimersByTime(1000);
    household().welcome(2);
    const push = household().lastPush();

    const refused = Object.fromEntries(push.changes.map(({ changeId }) => [changeId, "No."]));
    household().commit(push, refused);

    expect(sync.getState().problems).toEqual([
      "Couldn't save adding a note: No.",
      `Couldn't save adding a page to “${untitledNoteTitle(localToday())}”: No.`,
      "Couldn't save clearing a note's title: No.",
    ]);
  });

  it("forgets the refused changes it reported once they're dismissed", () => {
    startUpToDate();
    sync.renameSpace(home.id, "Our home");
    const push = household().lastPush();
    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "No." });

    sync.dismissProblems();

    expect(sync.getState().problems).toEqual([]);
  });

  it("shows the household's version when a change loses to one made later", () => {
    startUpToDate();
    sync.renameSpace(home.id, "Made earlier");
    const push = household().lastPush();

    household().update(spaceRow(2, home));
    household().commit(push);

    expect(names()).toEqual(["Inbox", "Home"]);
  });

  it("keeps changes made while offline, and sends them once connected", () => {
    sync.createSpace(SpaceKind.SHARED, "Garden");
    expect(names()).toEqual(["Garden"]);

    sync.start();
    expect(household().pushes()).toEqual([]);
    household().welcome(2);

    expect(household().lastPush().changes).toHaveLength(1);
  });

  it(`sends at most ${pushChangeLimit} changes in a push`, () => {
    for (let index = 0; index <= pushChangeLimit; index++) {
      sync.createSpace(SpaceKind.SHARED, `Space ${index}`);
    }

    startUpToDate();

    expect(
      household()
        .pushes()
        .map(({ changes }) => changes.length),
    ).toEqual([pushChangeLimit, 1]);
  });

  it("keeps an action's changes in one push, sending it in the next when it doesn't fit", () => {
    startUpToDate();
    household().closeWith(1006);
    for (let index = 1; index < pushChangeLimit; index++) {
      sync.renameSpace(home.id, `Home ${index}`);
    }
    sync.addTask(home.id, "Water the plants", { date: "2026-11-20", time: 9 * 60 });

    vi.advanceTimersByTime(1000);
    household().welcome(2);

    const [lone, action] = household().pushes();
    expect(lone?.changes).toHaveLength(pushChangeLimit - 1);
    expect(action?.changes.length).toBeGreaterThan(1);
    expect(new Set(action?.changes.map(({ actionId }) => actionId)).size).toBe(1);
  });

  it(`sends an action of more than ${pushChangeLimit} changes whole, in a push of its own`, () => {
    const tasks = Array.from({ length: pushChangeLimit + 1 }, (_, index) => ({
      id: newId(),
      spaceId: home.id,
      title: `Task ${index}`,
    }));
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, home),
        ...tasks.map((task, index) => itemRow(3 + index, task)),
      ],
      200,
    );
    household().closeWith(1006);
    sync.renameSpace(home.id, "Our home");
    sync.tickTasks(tasks.map(({ id }) => id));

    vi.advanceTimersByTime(1000);
    household().welcome(200);

    expect(
      household()
        .pushes()
        .map(({ changes }) => changes.length),
    ).toEqual([1, pushChangeLimit + 1]);
  });
});

describe("naming spaces", () => {
  it("drops spaces at the start and end of the names it sends", () => {
    startUpToDate();

    sync.createSpace(SpaceKind.SHARED, "  Garden ");
    sync.renameSpace(home.id, "\tOur home  ");

    const sent = household()
      .pushes()
      .flatMap(({ changes }) => changes)
      .map(nameIn);
    expect(sent).toEqual(["Garden", "Our home"]);
    expect(names()).toEqual(["Inbox", "Our home", "Garden"]);
  });

  it("shows a new space numbered at once when another the member sees has its name", () => {
    startUpToDate();

    sync.createSpace(SpaceKind.PERSONAL, "home");

    expect(names()).toEqual(["Inbox", "home 2", "Home"]);
    const push = household().lastPush();
    expect(push.changes.map(nameIn)).toEqual(["home"]);
  });

  it.each([
    ["a blank name", "   ", undefined, "A space's name can't be blank."],
    [
      "a name over 120 characters",
      "a".repeat(121),
      undefined,
      "A space's name can't be longer than 120 characters.",
    ],
    [
      "renaming to another space's name, ignoring case",
      " HOME ",
      "garden",
      "Another space you see is called “Home”.",
    ],
    ["renaming to the space's own name in another case", "HOME", "home", null],
    ["creating a space with a name another has, which is numbered", "Home", undefined, null],
  ])("says what's wrong with %s", (_, name, renaming, problem) => {
    startUpToDate();
    const garden = sync.createSpace(SpaceKind.SHARED, "Garden");
    const spaceId = { garden, home: home.id }[renaming ?? ""];

    expect(sync.nameProblem(name, spaceId)).toBe(problem);
  });
});

describe("space colours", () => {
  const colourOf = (spaceId: string) =>
    sync.getState().spaces.find(({ id }) => id === spaceId)?.colour;
  const sentCreates = () =>
    household()
      .pushes()
      .flatMap(({ changes }) => changes)
      .flatMap(({ change }) => (change.case === "spaceCreate" ? [change.value.colour] : []));

  it("gives a new space the first colour no space the member sees uses, and sends it", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, { ...home, colour: "terracotta" })]);

    const garden = sync.createSpace(SpaceKind.SHARED, "Garden");
    const work = sync.createSpace(SpaceKind.PERSONAL, "Work");

    expect([colourOf(garden), colourOf(work)]).toEqual(["sage", "berry"]);
    expect(sentCreates()).toEqual(["sage", "berry"]);
  });

  it("counts the Budget space's colour, though no list shows it", () => {
    startUpToDate([
      spaceRow(1, inbox),
      spaceRow(2, { ...home, colour: "terracotta" }),
      spaceRow(3, { name: "Budget", kind: SpaceKind.BUDGET, colour: "sage" }),
    ]);

    const garden = sync.createSpace(SpaceKind.SHARED, "Garden");

    expect(colourOf(garden)).toBe("berry");
  });

  it("leaves archived spaces out of a new space's colour", () => {
    startUpToDate([
      spaceRow(1, inbox),
      spaceRow(2, { ...home, colour: "terracotta", archived: true }),
    ]);

    const garden = sync.createSpace(SpaceKind.SHARED, "Garden");

    expect(colourOf(garden)).toBe("terracotta");
  });

  it("changes a space's colour at once, and keeps it once the household commits it", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, { ...home, colour: "terracotta" })]);

    sync.setSpaceColour(home.id, "teal");

    expect(colourOf(home.id)).toBe("teal");
    const push = household().lastPush();
    expect(
      push.changes.map(({ change }) => change.case === "spaceSetColour" && change.value),
    ).toEqual([expect.objectContaining({ spaceId: home.id, colour: "teal" })]);
    household().update(spaceRow(3, { ...home, colour: "teal" }));
    household().commit(push);
    expect(colourOf(home.id)).toBe("teal");
  });

  it("puts a space's colour back when the household refuses changing it", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, { ...home, colour: "terracotta" })]);
    sync.setSpaceColour(home.id, "teal");
    const push = household().lastPush();

    household().commit(push, {
      [push.changes[0]?.changeId ?? ""]: "This space is archived. Restore it to change it.",
    });

    expect(colourOf(home.id)).toBe("terracotta");
    expect(sync.getState().problems).toEqual([
      "Couldn't save changing a space's colour to teal: This space is archived. Restore it to change it.",
    ]);
  });
});

describe("showing a space's done tasks", () => {
  const showsDone = (spaceId: string) =>
    sync.getState().spaces.find(({ id }) => id === spaceId)?.showDone;

  it("shows a new space's done tasks before the household answers", () => {
    startUpToDate([spaceRow(1, inbox)]);

    const garden = sync.createSpace(SpaceKind.SHARED, "Garden");

    expect(showsDone(garden)).toBe(true);
  });

  it("hides a space's done tasks at once, and keeps them hidden once the household commits it", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, { ...home, showDone: true })]);

    sync.setSpaceShowDone(home.id, false);

    expect(showsDone(home.id)).toBe(false);
    const push = household().lastPush();
    expect(
      push.changes.map(({ change }) => change.case === "spaceSetShowDone" && change.value),
    ).toEqual([expect.objectContaining({ spaceId: home.id, showDone: false })]);
    household().update(spaceRow(3, { ...home, showDone: false }));
    household().commit(push);
    expect(showsDone(home.id)).toBe(false);
  });

  it("shows a space's done tasks again when the household refuses hiding them", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, { ...home, showDone: true })]);
    sync.setSpaceShowDone(home.id, false);
    const push = household().lastPush();

    household().commit(push, {
      [push.changes[0]?.changeId ?? ""]: "This space is archived. Restore it to change it.",
    });

    expect(showsDone(home.id)).toBe(true);
    expect(sync.getState().problems).toEqual([
      "Couldn't save hiding a space's done tasks: This space is archived. Restore it to change it.",
    ]);
  });
});

describe("archiving spaces", () => {
  const archivedNames = () => sync.getState().archivedSpaces.map(({ name }) => name);

  it("archives a space at once, taking it out of the spaces, and restores it", () => {
    startUpToDate();

    sync.archiveSpace(home.id);
    const whileArchived = { spaces: names(), archived: archivedNames() };
    sync.restoreSpace(home.id);

    expect(whileArchived).toEqual({ spaces: ["Inbox"], archived: ["Home"] });
    expect({ spaces: names(), archived: archivedNames() }).toEqual({
      spaces: ["Inbox", "Home"],
      archived: [],
    });
    const sent = household()
      .pushes()
      .flatMap(({ changes }) => changes)
      .map(({ change }) => change.case === "spaceSetArchived" && change.value);
    expect(sent).toEqual([
      expect.objectContaining({ spaceId: home.id, archived: true }),
      expect.objectContaining({ spaceId: home.id, archived: false }),
    ]);
  });

  it("keeps an archived space apart from the others, and its items, which are in it", () => {
    const task = { id: newId(), spaceId: home.id, title: "Buy milk" };
    startUpToDate([spaceRow(1, inbox), spaceRow(2, { ...home, archived: true }), itemRow(3, task)]);

    const state = sync.getState();

    expect(names()).toEqual(["Inbox"]);
    expect(archivedNames()).toEqual(["Home"]);
    expect(state.items.has(task.id)).toBe(true);
    expect(archivedSpaceOf(state, task)?.id).toBe(home.id);
    expect(archivedSpaceOf(state, { spaceId: inbox.id })).toBe(undefined);
  });

  it("puts a space back among the others when the household refuses archiving it", () => {
    startUpToDate();
    sync.archiveSpace(home.id);
    const push = household().lastPush();

    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "There's no such space." });

    expect(names()).toEqual(["Inbox", "Home"]);
    expect(sync.getState().problems).toEqual([
      "Couldn't save archiving a space: There's no such space.",
    ]);
  });

  it("says a rename to an archived space's name would be refused", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, { ...home, archived: true })]);
    const garden = sync.createSpace(SpaceKind.SHARED, "Garden");

    expect(sync.nameProblem("HOME", garden)).toBe("An archived space is called “Home”.");
  });
});

describe("losing the connection", () => {
  it("connects again, and catches up from where it left off", () => {
    startUpToDate();
    household().update(spaceRow(7, { ...home, name: "Our home" }));

    household().closeWith(1006);
    expect(sync.getState().status).toBe("offline");
    vi.advanceTimersByTime(1000);
    household().welcome(9);

    expect(connections).toHaveLength(2);
    expect(household().pulls()).toEqual([7]);
  });

  it("sends unsaved changes again, as the same changes, once connected again", () => {
    startUpToDate();
    sync.renameSpace(home.id, "Our home");
    const sent = household().lastPush();

    household().closeWith(1006);
    vi.advanceTimersByTime(1000);
    household().welcome(2);

    const again = household().lastPush();
    expect(again.changes.map(({ changeId }) => changeId)).toEqual(
      sent.changes.map(({ changeId }) => changeId),
    );
    expect(names()).toEqual(["Inbox", "Our home"]);
  });

  it("waits longer after each failed attempt, up to a limit", () => {
    sync.start();
    const waits: number[] = [];

    for (let attempt = 0; attempt < 7; attempt++) {
      const before = connections.length;
      household().closeWith(1006);
      let waited = 0;
      while (connections.length === before) {
        vi.advanceTimersByTime(500);
        waited += 500;
      }
      waits.push(waited);
    }

    expect(waits).toEqual([
      1000,
      2000,
      4000,
      8000,
      16000,
      longestReconnectDelay,
      longestReconnectDelay,
    ]);
  });

  it("waits only a moment again once a connection has worked", () => {
    sync.start();
    household().closeWith(1006);
    vi.advanceTimersByTime(1000);
    household().closeWith(1006);
    vi.advanceTimersByTime(2000);

    household().welcome(0);
    household().closeWith(1006);
    vi.advanceTimersByTime(1000);

    expect(connections).toHaveLength(4);
  });

  it("says it's still there, and connects again when the household goes quiet", () => {
    startUpToDate();

    vi.advanceTimersByTime(keepAliveInterval);
    expect(household().texts).toEqual(["ping"]);

    const quiet = household();
    vi.advanceTimersByTime(silenceLimit);
    expect(quiet.closedByDevice).toBe(true);
    vi.advanceTimersByTime(longestReconnectDelay);
    expect(household()).not.toBe(quiet);
  });

  it("says nothing on a connection until the household welcomes it", () => {
    sync.start();

    vi.advanceTimersByTime(keepAliveInterval);
    expect(household().texts).toEqual([]);

    household().welcome(2);
    vi.advanceTimersByTime(keepAliveInterval);
    expect(household().texts).toEqual(["ping"]);
  });

  it("connects again when a connection never opens", () => {
    sync.start();
    const unopened = household();

    vi.advanceTimersByTime(silenceLimit + keepAliveInterval);
    expect(unopened.texts).toEqual([]);
    expect(unopened.closedByDevice).toBe(true);
    vi.advanceTimersByTime(longestReconnectDelay);
    expect(household()).not.toBe(unopened);
  });

  it("stays connected while the household answers", () => {
    startUpToDate();

    for (let elapsed = 0; elapsed < 3 * silenceLimit; elapsed += keepAliveInterval) {
      vi.advanceTimersByTime(keepAliveInterval);
      household().events.received("pong");
    }

    expect(connections).toHaveLength(1);
  });

  it("stops connecting once the household says the session has ended", () => {
    startUpToDate();

    household().closeWith(signedOutCloseCode);
    vi.advanceTimersByTime(10 * longestReconnectDelay);

    expect(sync.getState().status).toBe("signed-out");
    expect(connections).toHaveLength(1);
  });

  it("stops connecting, without sending anything, once welcomed as another member", () => {
    sync.renameSpace(home.id, "Our home");
    sync.live.enter("day:2026-11-17");
    sync.start();

    household().welcome(2, housemate);
    vi.advanceTimersByTime(10 * longestReconnectDelay);

    expect(sync.getState()).toMatchObject({ status: "another-member", unsaved: 1 });
    expect(household().received).toEqual([]);
    expect(household().closedByDevice).toBe(true);
    expect(connections).toHaveLength(1);
  });

  it("stays stopped as another member's once stopped", () => {
    sync.start();
    household().welcome(2, housemate);

    sync.stop();

    expect(sync.getState().status).toBe("another-member");
  });

  it("catches up as usual when the household doesn't say whose the connection is", () => {
    sync.start();

    household().welcome(2, "");

    expect(sync.getState().status).toBe("catching-up");
    expect(household().pulls()).toEqual([0]);
  });

  it("closes the connection and stops connecting when stopped", () => {
    startUpToDate();

    sync.stop();
    vi.advanceTimersByTime(10 * longestReconnectDelay);

    expect(household().closedByDevice).toBe(true);
    expect(sync.getState().status).toBe("offline");
    expect(connections).toHaveLength(1);
  });
});

describe("a restored household", () => {
  const restored = "019b0a00-0000-7000-8000-000000000001";

  function reconnectedTo(generation: string, seq = 3) {
    household().closeWith(1001);
    vi.advanceTimersByTime(1000);
    household().welcome(seq, me, generation);
  }

  it("drops what the device received, and catches up from the start", () => {
    startUpToDate();
    household().update(spaceRow(7, { ...home, name: "Our home" }));

    reconnectedTo(restored);
    const whileCatchingUp = names();
    household().reply([spaceRow(1, inbox), spaceRow(2, home)], 3);

    expect(whileCatchingUp).toEqual([]);
    expect(household().pulls()).toEqual([0]);
    expect(names()).toEqual(["Inbox", "Home"]);
  });

  it("keeps the rows of the restored household even when they're older than those it dropped", () => {
    startUpToDate();
    household().update(spaceRow(7, { ...home, name: "Our home" }));

    reconnectedTo(restored);
    household().reply([spaceRow(2, { ...home, name: "Home" })], 3);
    household().update({
      seq: 4n,
      row: { case: "deleted", value: { kind: RowKind.SPACE, id: inbox.id } },
    });
    household().update(spaceRow(3, inbox));

    expect(names()).toEqual(["Home"]);
  });

  it("keeps its unsent changes, shows them, and sends them again", () => {
    startUpToDate();
    household().closeWith(1006);
    sync.renameSpace(home.id, "Our home");
    vi.advanceTimersByTime(1000);

    household().welcome(3, me, restored);
    const sent = household().lastPush();
    household().reply([spaceRow(1, inbox), spaceRow(2, home)], 3);

    expect(sent.changes.map(nameIn)).toEqual(["Our home"]);
    expect(names()).toEqual(["Inbox", "Our home"]);
    expect(sync.getState().unsaved).toBe(1);
  });

  it("pulls the ink of the page it shows again from the start", () => {
    const day = dayPageId("2026-11-25");
    sync.followInk(day);
    startUpToDate();
    household().inkReply(day, [], 9);

    reconnectedTo(restored);

    expect(household().inkPulls()).toEqual([{ pageId: day, cursor: 0 }]);
  });

  it("starts over only once, and catches up from where it left off after that", () => {
    startUpToDate();
    reconnectedTo(restored);
    household().reply([spaceRow(3, home)], 3);

    reconnectedTo(restored, 5);

    expect(household().pulls()).toEqual([3]);
    expect(names()).toEqual(["Home"]);
  });
});

describe("a frozen household", () => {
  const why = "Foyer is moving to its new app.";

  function startFrozen() {
    sync.start();
    household().welcome(2);
    household().freeze(why);
    household().reply([spaceRow(1, inbox), spaceRow(2, home)], 2);
  }

  it("is read to the end, and says why it takes no changes", () => {
    startFrozen();

    expect(names()).toEqual(["Inbox", "Home"]);
    expect(sync.getState()).toMatchObject({ status: "frozen", whyFrozen: why });
  });

  it("can freeze while the device is up to date", () => {
    startUpToDate();

    household().freeze(why);

    expect(sync.getState()).toMatchObject({ status: "frozen", whyFrozen: why });
  });

  it("is sent none of what the member changes, which shows and stays on the device", () => {
    startFrozen();

    sync.renameSpace(home.id, "Our home");

    expect(household().pushes()).toEqual([]);
    expect(names()).toEqual(["Inbox", "Our home"]);
    expect(sync.getState().unsaved).toBe(1);
  });

  it("gets what was changed meanwhile once it takes changes again", () => {
    startFrozen();
    sync.renameSpace(home.id, "Our home");

    household().closeWith(1012);
    vi.advanceTimersByTime(1000);
    household().welcome(2);
    household().reply([], 2);

    expect(household().lastPush().changes.map(nameIn)).toEqual(["Our home"]);
    expect(sync.getState()).toMatchObject({ status: "up-to-date", whyFrozen: null });
  });

  it("gets a change it never answered again once it takes changes", () => {
    startUpToDate();
    sync.renameSpace(home.id, "Our home");
    household().freeze(why);

    household().closeWith(1012);
    vi.advanceTimersByTime(1000);
    household().welcome(2);
    household().reply([], 2);

    expect(household().lastPush().changes.map(nameIn)).toEqual(["Our home"]);
  });

  it("is no longer said to be frozen once the connection is lost", () => {
    startFrozen();

    household().closeWith(1006);

    expect(sync.getState()).toMatchObject({ status: "offline", whyFrozen: null });
  });
});

describe("keeping unsent changes between launches", () => {
  let unsent: KeptChanges;

  function launch() {
    sync.stop();
    sync = new HouseholdSync({ memberId: me, connect, unsent });
  }

  async function startedUpToDate(rows?: RowInit[], seq?: number) {
    startUpToDate(rows, seq);
    await vi.advanceTimersByTimeAsync(0);
  }

  function keptIds() {
    return unsent.kept.map(({ changeId }) => changeId);
  }

  beforeEach(() => {
    unsent = new KeptChanges();
    launch();
  });

  it("keeps each change as it's made, encoded as it's sent", async () => {
    await startedUpToDate();
    household().closeWith(1006);

    sync.renameSpace(home.id, "Our home");

    const [kept] = unsent.kept;
    expect(unsent.kept).toHaveLength(1);
    expect(kept?.describe).toBe("renaming a space to “Our home”");
    const change = fromBinary(ChangeSchema, kept?.encoded ?? new Uint8Array());
    expect(change.changeId).toBe(kept?.changeId);
    expect(nameIn(change)).toBe("Our home");
  });

  it("forgets the changes the household commits", async () => {
    await startedUpToDate();
    sync.addTask(home.id, "Water the plants", { date: "2026-11-20", time: 9 * 60 });
    expect(unsent.kept.length).toBeGreaterThan(1);

    household().commit(household().lastPush());

    expect(unsent.kept).toEqual([]);
  });

  it("forgets the changes the household refuses", async () => {
    await startedUpToDate();
    sync.renameSpace(home.id, "Our home");
    const push = household().lastPush();

    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "Not your space." });

    expect(unsent.kept).toEqual([]);
    expect(sync.getState().problems).toHaveLength(1);
  });

  it("sends the changes kept from before first, as the same changes, and shows them at once", async () => {
    await startedUpToDate();
    household().closeWith(1006);
    sync.addTask(home.id, "Water the plants", { date: "2026-11-20", time: 9 * 60 });
    const before = keptIds();

    launch();
    sync.start();
    sync.renameSpace(home.id, "Our home");
    await vi.advanceTimersByTimeAsync(0);
    expect(sync.getState().unsaved).toBe(before.length + 1);
    expect([...sync.getState().items.values()].map(({ title }) => title)).toEqual([
      "Water the plants",
    ]);
    household().welcome(2);

    const sent = household()
      .pushes()
      .flatMap(({ changes }) => changes);
    expect(sent.map(({ changeId }) => changeId)).toEqual([...before, ...keptIds().slice(-1)]);
    const actions = new Set(sent.slice(0, -1).map(({ actionId }) => actionId));
    expect(actions.size).toBe(1);
    expect(actions.has("")).toBe(false);
  });

  it("pushes nothing until the changes kept from before are back", async () => {
    await startedUpToDate();
    household().closeWith(1006);
    sync.renameSpace(home.id, "Our home");

    launch();
    sync.start();
    household().welcome(2);
    expect(household().pushes()).toEqual([]);
    await vi.advanceTimersByTimeAsync(0);

    expect(household().pushes()).toHaveLength(1);
  });

  it("says it's up to date only once the changes kept from before are back", async () => {
    await startedUpToDate();
    household().closeWith(1006);
    sync.renameSpace(home.id, "Our home");

    launch();
    startUpToDate();
    expect(sync.getState()).toMatchObject({ status: "catching-up", unsaved: 0 });
    await vi.advanceTimersByTimeAsync(0);

    expect(sync.getState()).toMatchObject({ status: "up-to-date", unsaved: 1 });
  });

  it("says a change kept from before couldn't be saved, in the words it was made with", async () => {
    await startedUpToDate();
    household().closeWith(1006);
    sync.renameSpace(home.id, "Our home");

    launch();
    await startedUpToDate();
    const push = household().lastPush();
    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "Not your space." });

    expect(sync.getState().problems).toEqual([
      "Couldn't save renaming a space to “Our home”: Not your space.",
    ]);
    expect(names()).toEqual(["Inbox", "Home"]);
  });

  it("leaves the kept changes for the app to forget or send once the household says the session has ended", async () => {
    await startedUpToDate();
    household().closeWith(1006);
    sync.renameSpace(home.id, "Our home");
    const kept = keptIds();
    vi.advanceTimersByTime(1000);

    household().closeWith(signedOutCloseCode);

    expect(keptIds()).toEqual(kept);
    expect(kept).toHaveLength(1);
  });

  it("keeps its member's changes, unsent, once welcomed as another member", async () => {
    await startedUpToDate();
    household().closeWith(1006);
    sync.renameSpace(home.id, "Our home");
    const kept = keptIds();
    vi.advanceTimersByTime(1000);

    household().welcome(2, housemate);

    expect(keptIds()).toEqual(kept);
    expect(kept).toHaveLength(1);
    expect(household().pushes()).toEqual([]);
  });

  it("sends a change made before it started once, though it's kept too", async () => {
    sync.renameSpace(home.id, "Our home");

    await startedUpToDate();

    expect(
      household()
        .lastPush()
        .changes.map(({ changeId }) => changeId),
    ).toEqual(keptIds());
  });

  it("forgets a kept change it can't read, and sends the others", async () => {
    await startedUpToDate();
    household().closeWith(1006);
    sync.renameSpace(home.id, "Our home");
    const readable = keptIds();
    unsent.kept.unshift({ changeId: newId(), encoded: new Uint8Array([255]), describe: "" });

    launch();
    await startedUpToDate();

    expect(
      household()
        .lastPush()
        .changes.map(({ changeId }) => changeId),
    ).toEqual(readable);
    expect(keptIds()).toEqual(readable);
  });

  it("starts with nothing kept when what was kept can't be read", async () => {
    unsent.load = () => Promise.reject(new Error("The browser keeps nothing"));

    await startedUpToDate();
    sync.renameSpace(home.id, "Our home");

    expect(household().lastPush().changes).toHaveLength(1);
  });
});

describe("keeping the household's spaces between launches", () => {
  class SpacesOnDevice implements KeptSpaces {
    kept: Space[] = [];
    keeps = 0;
    loading: Promise<Space[]> | null = null;
    load = () => this.loading ?? Promise.resolve([...this.kept]);
    keep = (spaces: Space[]) => {
      this.kept = [...spaces];
      this.keeps += 1;
    };
  }

  const garden = { id: "019a8f4e-5c00-7000-8000-0000000000a3", name: "Garden" };
  let keptSpaces: SpacesOnDevice;

  async function launched(...spaces: { id: string; name: string; kind?: SpaceKind }[]) {
    keptSpaces.kept = spaces.map((space) =>
      create(SpaceSchema, { kind: SpaceKind.SHARED, ...space }),
    );
    sync.stop();
    sync = new HouseholdSync({ memberId: me, connect, keptSpaces });
    sync.start();
    await vi.advanceTimersByTimeAsync(0);
  }

  function keptNames() {
    return keptSpaces.kept.map(({ name, kind }) => (kind === SpaceKind.INBOX ? "Inbox" : name));
  }

  beforeEach(() => {
    keptSpaces = new SpacesOnDevice();
  });

  it("shows the spaces kept from before while it can't reach the household", async () => {
    await launched(inbox, home);
    household().closeWith(1006);

    expect(names()).toEqual(["Inbox", "Home"]);
    expect(sync.getState().status).not.toBe("up-to-date");
  });

  it("adds a task to a kept space while offline, and sends it once it connects", async () => {
    await launched(inbox, home);
    household().closeWith(1006);

    const itemId = sync.addTask(inbox.id, "Buy milk");
    expect(sync.getState().items.get(itemId)?.spaceId).toBe(inbox.id);
    vi.advanceTimersByTime(longestReconnectDelay);
    household().welcome(2);

    const [made] = household().lastPush().changes;
    expect(made?.change).toMatchObject({
      case: "itemCreate",
      value: { itemId, spaceId: inbox.id },
    });
  });

  it("shows the household's spaces in place of those kept once it has caught up", async () => {
    await launched(inbox, home, garden);
    household().welcome(2);
    household().reply([spaceRow(1, inbox)], 1, false);
    const whileCatchingUp = names();

    household().reply([spaceRow(2, { ...home, name: "Our home" })], 2);

    expect(whileCatchingUp).toEqual(["Inbox", "Home", "Garden"]);
    expect(names()).toEqual(["Inbox", "Our home"]);
  });

  it("drops the spaces kept from before once it has caught up, even if they're read after", async () => {
    let read = (_: Space[]) => {};
    keptSpaces.loading = new Promise((resolve) => {
      read = resolve;
    });
    sync.stop();
    sync = new HouseholdSync({ memberId: me, connect, keptSpaces });

    startUpToDate([spaceRow(1, inbox)], 1);
    read([create(SpaceSchema, home)]);
    await vi.advanceTimersByTimeAsync(0);

    expect(names()).toEqual(["Inbox"]);
    expect(sync.getState().status).toBe("up-to-date");
  });

  it("keeps the household's spaces once it has caught up, and again when they change", async () => {
    await launched();
    household().welcome(2);
    household().reply([spaceRow(1, inbox)], 1, false);
    const whileCatchingUp = keptSpaces.keeps;

    household().reply([spaceRow(2, home)], 2);
    const caughtUp = keptNames();
    household().update(spaceRow(3, { ...home, name: "Our home" }));

    expect(whileCatchingUp).toBe(0);
    expect(caughtUp).toEqual(["Inbox", "Home"]);
    expect(keptNames()).toEqual(["Inbox", "Our home"]);
  });

  it("keeps nothing while it catches up from the start after the household is restored", async () => {
    await launched();
    startUpToDate();
    household().closeWith(1001);
    vi.advanceTimersByTime(longestReconnectDelay);
    household().welcome(3, me, "019b0a00-0000-7000-8000-000000000001");

    household().reply([spaceRow(1, inbox)], 1, false);
    const whileCatchingUp = keptNames();
    household().reply([spaceRow(3, garden)], 3);

    expect(whileCatchingUp).toEqual(["Inbox", "Home"]);
    expect(keptNames()).toEqual(["Inbox", "Garden"]);
  });

  it("keeps the spaces again only when the household changes one", async () => {
    await launched();
    startUpToDate();
    const keeps = keptSpaces.keeps;

    household().update(memberRow(3, { id: me, name: "Sam" }));
    sync.renameSpace(home.id, "Our home");

    expect(keeps).toBe(1);
    expect(keptSpaces.keeps).toBe(1);
  });

  it("keeps the spaces the household sends, not the changes it hasn't saved yet", async () => {
    await launched();
    startUpToDate();
    sync.renameSpace(home.id, "Our home");
    household().update(spaceRow(3, garden));

    expect(keptNames()).toEqual(["Inbox", "Home", "Garden"]);
  });
});

describe("watching the state", () => {
  it("tells subscribers about each change until they unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = sync.subscribe(listener);
    startUpToDate();
    const calls = listener.mock.calls.length;

    unsubscribe();
    sync.createSpace(SpaceKind.SHARED, "Garden");

    expect(calls).toBeGreaterThan(0);
    expect(listener).toHaveBeenCalledTimes(calls);
  });

  it("returns the same state until something changes", () => {
    startUpToDate();
    const before = sync.getState();

    expect(sync.getState()).toBe(before);
    sync.createSpace(SpaceKind.SHARED, "Garden");
    expect(sync.getState()).not.toBe(before);
  });
});

describe("the sync address", () => {
  it.each([
    ["http://localhost:8787", "ws://localhost:8787/sync"],
    ["https://foyer.example.com", "wss://foyer.example.com/sync"],
  ])("of %s is %s", (backendUrl, address) => {
    expect(syncAddress(backendUrl)).toBe(address);
  });
});

describe("a WebSocket's events", () => {
  type FakeSocket = {
    binaryType: string;
    onopen: () => void;
    onmessage: (event: { data: unknown }) => void;
    onclose: (event: { code?: number }) => void;
  };

  function reported() {
    const socket = { binaryType: "blob" } as FakeSocket;
    const events = { opened: vi.fn(), received: vi.fn(), closed: vi.fn() };
    reportEvents(socket as unknown as WebSocket, events);
    return { socket, events };
  }

  it("asks for binary messages as bytes, and reports them as bytes", () => {
    const { socket, events } = reported();

    socket.onmessage({ data: new Uint8Array([1, 2, 3]).buffer });

    expect(socket.binaryType).toBe("arraybuffer");
    expect(events.received).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]));
  });

  it("reports text messages as text", () => {
    const { socket, events } = reported();

    socket.onmessage({ data: "pong" });

    expect(events.received).toHaveBeenCalledWith("pong");
  });

  it("reports that it opened", () => {
    const { socket, events } = reported();

    socket.onopen();

    expect(events.opened).toHaveBeenCalled();
  });

  it.each([
    ["with its code", signedOutCloseCode, signedOutCloseCode],
    ["as 0 when it has no code", undefined, 0],
  ])("reports that it closed, %s", (_, code, reportedCode) => {
    const { socket, events } = reported();

    socket.onclose({ code });

    expect(events.closed).toHaveBeenCalledWith(reportedCode);
  });
});

describe("the live lane", () => {
  it("enters the device's page each time it connects, on the same connection", () => {
    sync.live.enter("day:2026-11-17");
    startUpToDate();
    expect(household().entered()).toEqual(["day:2026-11-17"]);

    household().closeWith(1006);
    vi.advanceTimersByTime(1000);
    household().welcome(2);

    expect(household().entered()).toEqual(["day:2026-11-17"]);
  });

  it.each<[string, (noteId: string) => void]>([
    [
      "something put on its page",
      (noteId) => sync.addText(itemPageId(noteId), { x: 40, y: 40 }, 300, "Seeds to swap"),
    ],
    ["its title", (noteId) => sync.setTitle(noteId, "Seeds to swap")],
  ])("enters a fresh page again once its note is sent, made by %s", (_, make) => {
    startUpToDate();
    const noteId = newId();
    const pageId = itemPageId(noteId);
    sync.startFreshNote({ noteId, spaceId: home.id });
    sync.live.enter(pageId);

    make(noteId);
    sync.addText(pageId, { x: 40, y: 200 }, 300, "Bulbs");

    expect(household().entered()).toEqual([pageId, pageId]);
    const sent = household().received.map(({ message }) => message.case);
    expect(sent.lastIndexOf("enter")).toBe(sent.indexOf("push") + 1);
  });

  it("enters a fresh page made while offline once its note is sent on connecting", () => {
    startUpToDate();
    const noteId = newId();
    const pageId = itemPageId(noteId);
    sync.startFreshNote({ noteId, spaceId: home.id });
    sync.live.enter(pageId);
    household().closeWith(1006);
    sync.addText(pageId, { x: 40, y: 40 }, 300, "Seeds to swap");

    vi.advanceTimersByTime(1000);
    household().welcome(2);

    expect(household().entered()).toEqual([pageId]);
    const sent = household().received.map(({ message }) => message.case);
    expect(sent.indexOf("enter")).toBeGreaterThan(sent.indexOf("push"));
  });

  it("keeps who else is on the page, and forgets them once the connection closes", () => {
    sync.live.enter("day:2026-11-17");
    startUpToDate();

    household().here("day:2026-11-17", housemate);
    expect(sync.live.getState().here).toEqual([{ memberId: housemate, position: null }]);

    household().closeWith(1006);
    expect(sync.live.getState().here).toEqual([]);
  });
});

describe("tasks and stickers", () => {
  const party = { id: "019a8f4e-5c00-7000-8000-0000000000c0", spaceId: inbox.id, title: "Party" };
  const partyBody = itemPageId(party.id);
  const task = {
    id: "019a8f4e-5c00-7000-8000-0000000000c1",
    spaceId: inbox.id,
    title: "Buy milk",
    parentId: party.id,
  };
  const sticker = {
    id: "019a8f4e-5c00-7000-8000-0000000000d1",
    pageId: partyBody,
    itemId: task.id,
  };
  const withSticker = () => [
    spaceRow(1, inbox),
    spaceRow(2, home),
    itemRow(3, party),
    pageRow(4, { id: partyBody, kind: PageKind.ITEM, itemId: party.id }),
    itemRow(5, task),
    stickerRow(6, sticker),
  ];

  function changesIn(push: Push) {
    return push.changes.map(({ change }) => ({ case: change.case, value: change.value }));
  }

  it("keeps the tasks and stickers the household sends, and drops a removed sticker", () => {
    startUpToDate(withSticker(), 6);

    expect(sync.getState().items.get(task.id)).toMatchObject({ title: "Buy milk" });
    expect(sync.getState().stickers.get(sticker.id)).toMatchObject({ pageId: partyBody, x: 36 });

    household().update({
      seq: 7n,
      row: { case: "deleted", value: { kind: RowKind.STICKER, id: sticker.id } },
    });

    expect(sync.getState().stickers.size).toBe(0);
    expect(sync.getState().items.has(task.id)).toBe(true);
  });

  it("adds a task at the end of its space's list, on no page, at once", () => {
    const milk = { id: "019a8f4e-5c00-7000-8000-0000000000c2", spaceId: inbox.id, title: "Milk" };
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...milk, position: "V" })], 2);

    const itemId = sync.addTask(inbox.id, "  Buy bread ");

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "itemCreate",
        value: expect.objectContaining({
          itemId,
          kind: ItemKind.TASK,
          spaceId: inbox.id,
          title: "Buy bread",
        }),
      },
    ]);
    const state = sync.getState();
    expect(state.items.get(itemId)).toMatchObject({ title: "Buy bread", createdBy: me });
    expect(listOf(inbox.id)).toEqual([milk.id, itemId]);
    expect(state.pages.size).toBe(0);
    expect(state.stickers.size).toBe(0);
    expect(state.unsaved).toBe(1);
  });

  it("adds several tasks at the end of their space's list, in order, as one action", () => {
    const milk = { id: "019a8f4e-5c00-7000-8000-0000000000c2", spaceId: inbox.id, title: "Milk" };
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...milk, position: "V" })], 2);

    const itemIds = sync.addTasks(inbox.id, ["Eggs", " Bread "]);

    const push = household().lastPush();
    expect(changesIn(push)).toEqual(
      itemIds.map((itemId, index) => ({
        case: "itemCreate",
        value: expect.objectContaining({ itemId, title: ["Eggs", "Bread"][index] }),
      })),
    );
    expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
    expect(listOf(inbox.id)).toEqual([milk.id, ...itemIds]);
    expect(sync.getState().unsaved).toBe(2);
  });

  it("says what several tasks added together were when the household refuses them", () => {
    startUpToDate([spaceRow(1, inbox)], 1);
    sync.addTasks(inbox.id, ["Eggs", "Bread", "Butter"]);
    const push = household().lastPush();

    household().commit(
      push,
      Object.fromEntries(push.changes.map(({ changeId }) => [changeId, "No."])),
    );

    expect(sync.getState().problems).toEqual(["Couldn't save adding “Eggs” and 2 more: No."]);
  });

  it("deletes several tasks, and what's under them, as one action", () => {
    startUpToDate(withSticker(), 6);
    const [eggs = ""] = sync.addTasks(home.id, ["Eggs"]);

    sync.deleteTasks([party.id, eggs]);

    const push = household().lastPush();
    expect(changesIn(push)).toEqual([
      { case: "itemDelete", value: expect.objectContaining({ itemId: task.id }) },
      { case: "itemDelete", value: expect.objectContaining({ itemId: party.id }) },
      { case: "itemDelete", value: expect.objectContaining({ itemId: eggs }) },
    ]);
    expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
    expect(sync.getState().items.size).toBe(0);
    expect(sync.getState().stickers.size).toBe(0);
  });

  it("deletes nothing when none of the tasks are left", () => {
    startUpToDate(withSticker(), 6);
    const pushes = household().pushes().length;

    sync.deleteTasks(["019a8f4e-5c00-7000-8000-0000000000ff"]);

    expect(household().pushes()).toHaveLength(pushes);
    expect(sync.getState().items.size).toBe(2);
  });

  it("adds a task with the words its document starts with, a line of text each, in the same action", () => {
    startUpToDate([spaceRow(1, inbox)], 1);

    const itemId = sync.addTask(inbox.id, "Picture hooks", {
      words: "Two, for the hall\n\n*Brass*, if they have them",
    });

    const push = household().lastPush();
    expect(changesIn(push)).toEqual([
      { case: "itemCreate", value: expect.objectContaining({ itemId, description: "", date: "" }) },
      {
        case: "listLineCreate",
        value: expect.objectContaining({ parentId: itemId, markdown: "Two, for the hall" }),
      },
      {
        case: "listLineCreate",
        value: expect.objectContaining({
          parentId: itemId,
          markdown: "\\*Brass\\*, if they have them",
        }),
      },
    ]);
    expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
    const lines = [...sync.getState().listLines.values()].sort(byPosition);
    expect(lines.map(({ parentId, markdown }) => ({ parentId, markdown }))).toEqual([
      { parentId: itemId, markdown: "Two, for the hall" },
      { parentId: itemId, markdown: "\\*Brass\\*, if they have them" },
    ]);
  });

  it("adds a dated task that repeats in the same push, and leaves the rule off without a date", () => {
    startUpToDate([spaceRow(1, inbox)], 1);
    const weekly: RepeatRule = { frequency: "weekly", interval: 1, days: ["TU"] };

    const itemId = sync.addTask(inbox.id, "Bins out", {
      date: "2026-12-15",
      repeat: { rule: weekly, from: "schedule" },
    });

    expect(changesIn(household().lastPush())).toEqual([
      { case: "itemCreate", value: expect.objectContaining({ itemId, date: "2026-12-15" }) },
      {
        case: "itemSetRepeat",
        value: expect.objectContaining({
          itemId,
          repeat: "FREQ=WEEKLY;BYDAY=TU",
          repeatFrom: RepeatFrom.SCHEDULE,
        }),
      },
    ]);
    expect(sync.getState().items.get(itemId)).toMatchObject({ repeat: "FREQ=WEEKLY;BYDAY=TU" });

    const undated = sync.addTask(inbox.id, "Someday", {
      repeat: { rule: weekly, from: "schedule" },
    });

    expect(changesIn(household().lastPush())).toEqual([
      { case: "itemCreate", value: expect.objectContaining({ itemId: undated, date: "" }) },
    ]);
  });

  it("moves a sticker at once, bringing it to the top, until the household says otherwise", () => {
    vi.setSystemTime(Date.UTC(2026, 10, 17, 9));
    const other = { ...sticker, id: "019a8f4e-5c00-7000-8000-0000000000d2", placedAt: 1000 };
    startUpToDate([...withSticker(), stickerRow(7, other)], 7);

    sync.moveSticker(sticker.id, 120, 200);

    const push = household().lastPush();
    expect(changesIn(push)).toEqual([
      {
        case: "stickerMove",
        value: expect.objectContaining({ stickerId: sticker.id, x: 120, y: 200 }),
      },
    ]);
    const stacked = stickersOn(partyBody, sync.getState().stickers.values());
    expect(stacked.map(({ id, x, y }) => ({ id, x, y }))).toEqual([
      { id: other.id, x: 36, y: 48 },
      { id: sticker.id, x: 120, y: 200 },
    ]);

    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "There's no such sticker." });

    expect(sync.getState().stickers.get(sticker.id)).toMatchObject({ x: 36, y: 48 });
    expect(sync.getState().problems).toEqual([
      "Couldn't save moving a sticker: There's no such sticker.",
    ]);
  });

  it("changes a task's title and date at once, and undoes a refused change", () => {
    const milk = { id: task.id, spaceId: inbox.id, title: "Buy milk" };
    startUpToDate([spaceRow(1, inbox), itemRow(2, milk)], 2);

    sync.setTitle(task.id, " Buy oat milk ");
    sync.setDate(task.id, "2026-11-20");

    const pushed = household()
      .pushes()
      .flatMap(({ changes }) => changes.filter((change) => !onPages(change)));
    expect(pushed.map(({ change }) => ({ case: change.case, value: change.value }))).toEqual([
      {
        case: "itemSetTitle",
        value: expect.objectContaining({ itemId: task.id, title: "Buy oat milk" }),
      },
      {
        case: "itemSetDate",
        value: expect.objectContaining({ itemId: task.id, date: "2026-11-20" }),
      },
    ]);
    expect(sync.getState().items.get(task.id)).toMatchObject({
      title: "Buy oat milk",
      date: "2026-11-20",
    });

    const push = household().lastPush();
    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "There's no such item." });

    expect(sync.getState().items.get(task.id)).toMatchObject({ date: "" });
    expect(sync.getState().problems).toEqual([
      "Couldn't save changing a task's date: There's no such item.",
    ]);
  });

  it("moves a task to the end of another space's list, taking it out of the task it's under", () => {
    const cat = { id: "019a8f4e-5c00-7000-8000-0000000000c3", spaceId: home.id, title: "Cat" };
    startUpToDate([...withSticker(), itemRow(7, { ...cat, position: "z" })], 7);

    sync.moveTask(task.id, home.id);

    expect(changesIn(household().lastPush())).toEqual([
      { case: "itemSetParent", value: expect.objectContaining({ itemId: task.id, parentId: "" }) },
      { case: "itemMove", value: expect.objectContaining({ itemId: task.id, spaceId: home.id }) },
      { case: "stickerRemove", value: expect.objectContaining({ stickerId: sticker.id }) },
    ]);
    const state = sync.getState();
    expect(state.items.get(task.id)).toMatchObject({ spaceId: home.id, parentId: "" });
    expect(listOf(home.id)).toEqual([cat.id, task.id]);
    expect(stickersOn(partyBody, state.stickers.values())).toEqual([]);
  });

  it("moves nothing when a task is already in the space", () => {
    startUpToDate(withSticker(), 6);

    sync.moveTask(task.id, inbox.id);

    expect(household().pushes()).toEqual([]);
  });

  it("moves an item to another space and says where it was, to put it back there", () => {
    const placed = { ...task, position: "M" };
    startUpToDate([...withSticker().slice(0, 4), itemRow(5, placed), stickerRow(6, sticker)], 6);

    const was = sync.moveToSpace(task.id, home.id);

    expect(was).toEqual({ spaceId: inbox.id, parentId: party.id, position: "M" });
    expect(sync.getState().items.get(task.id)).toMatchObject({ spaceId: home.id, parentId: "" });
    expect(sync.moveToSpace(task.id, home.id)).toBe(null);
  });

  it("puts an item back under the task it was under, at its place in its document, in one action", () => {
    startUpToDate(withSticker(), 6);
    const was = sync.moveToSpace(task.id, home.id);
    if (!was) throw new Error("It didn't move");

    sync.putBack(task.id, { ...was, position: "M" });

    const push = household().lastPush();
    expect(changesIn(push)).toEqual([
      {
        case: "itemSetParent",
        value: expect.objectContaining({ itemId: task.id, parentId: party.id }),
      },
      {
        case: "itemSetPosition",
        value: expect.objectContaining({ itemId: task.id, position: "M" }),
      },
    ]);
    expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
    const state = sync.getState();
    expect(state.items.get(task.id)).toMatchObject({
      spaceId: inbox.id,
      parentId: party.id,
      position: "M",
    });
    expect(stickersOn(partyBody, state.stickers.values())).toEqual([]);
  });

  it("puts an item back at its place in its space's list once the item it was under is gone", () => {
    startUpToDate(withSticker(), 6);
    const was = sync.moveToSpace(task.id, home.id);
    if (!was) throw new Error("It didn't move");
    sync.deleteTask(party.id);

    sync.putBack(task.id, { ...was, position: "M" });

    expect(changesIn(household().lastPush())).toEqual([
      { case: "itemMove", value: expect.objectContaining({ itemId: task.id, spaceId: inbox.id }) },
      {
        case: "itemSetPosition",
        value: expect.objectContaining({ itemId: task.id, position: "M" }),
      },
    ]);
    expect(sync.getState().items.get(task.id)).toMatchObject({
      spaceId: inbox.id,
      parentId: "",
      position: "M",
    });
  });

  it("deletes a task and its stickers at once", () => {
    startUpToDate(withSticker(), 6);

    sync.deleteTask(task.id);

    expect(changesIn(household().lastPush())).toEqual([
      { case: "itemDelete", value: expect.objectContaining({ itemId: task.id }) },
    ]);
    expect(sync.getState().items.has(task.id)).toBe(false);
    expect(sync.getState().stickers.size).toBe(0);
  });

  it("drops a task the household says the member no longer sees, keeping its stickers hidden", () => {
    startUpToDate(withSticker(), 6);

    household().update({
      seq: 7n,
      row: { case: "deleted", value: { kind: RowKind.ITEM, id: task.id } },
    });

    expect(sync.getState().items.has(task.id)).toBe(false);
    expect(sync.getState().stickers.has(sticker.id)).toBe(true);
  });

  it("says why a task's title would be refused", () => {
    expect(sync.titleProblem("   ")).toBe("A title can't be blank.");
    expect(sync.titleProblem("   ", ItemKind.EVENT)).toBe("A title can't be blank.");
    expect(sync.titleProblem(" Buy milk ")).toBe(null);
  });

  it("takes an empty title on a note, which leaves it untitled, but not one too long", () => {
    expect(sync.titleProblem("   ", ItemKind.NOTE)).toBe(null);
    expect(sync.titleProblem("a".repeat(501), ItemKind.NOTE)).toBe(
      "A title can't be longer than 500 characters.",
    );
  });
});

describe("ordering a list", () => {
  const first = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: inbox.id, title: "Milk" };
  const second = { id: "019a8f4e-5c00-7000-8000-0000000000c2", spaceId: inbox.id, title: "Bread" };
  const third = { id: "019a8f4e-5c00-7000-8000-0000000000c3", spaceId: inbox.id, title: "Eggs" };
  const inOrder = () => [
    spaceRow(1, inbox),
    spaceRow(2, home),
    itemRow(3, { ...first, position: "V" }),
    itemRow(4, { ...second, position: "W" }),
    itemRow(5, { ...third, position: "X" }),
  ];

  function positionsSet() {
    return household()
      .lastPush()
      .changes.map(({ change }) =>
        change.case === "itemSetPosition" ? change.value.itemId : change.case,
      );
  }

  it("moves a task to the start of its list at once, giving it a place before the first", () => {
    startUpToDate(inOrder(), 5);

    sync.moveInList(third.id, null);

    expect(positionsSet()).toEqual([third.id]);
    expect(listOf(inbox.id)).toEqual([third.id, first.id, second.id]);
    expect(sync.getState().unsaved).toBe(1);
  });

  it("moves a task to just after another, between it and the next", () => {
    startUpToDate(inOrder(), 5);

    sync.moveInList(first.id, second.id);

    expect(positionsSet()).toEqual([first.id]);
    expect(listOf(inbox.id)).toEqual([second.id, first.id, third.id]);
    const position = sync.getState().items.get(first.id)?.position ?? "";
    expect(position > "W" && position < "X").toBe(true);
  });

  it("gives new places to the tasks beside it that share one, as few as it can", () => {
    startUpToDate(
      [
        spaceRow(1, inbox),
        itemRow(3, { ...first, position: "V" }),
        itemRow(4, { ...second, position: "V" }),
        itemRow(5, { ...third, position: "X" }),
      ],
      5,
    );

    sync.moveInList(third.id, first.id);

    expect(new Set(positionsSet())).toEqual(new Set([third.id, second.id]));
    expect(listOf(inbox.id)).toEqual([first.id, third.id, second.id]);
    expect(
      household()
        .lastPush()
        .changes.every(({ actionId }) => actionId !== ""),
    ).toBe(true);
  });

  it("gives a task with no place yet one as it moves", () => {
    startUpToDate(
      [spaceRow(1, inbox), itemRow(3, { ...first, position: "V" }), itemRow(4, second)],
      4,
    );

    sync.moveInList(second.id, first.id);

    expect(positionsSet()).toEqual([second.id]);
    expect(listOf(inbox.id)).toEqual([first.id, second.id]);
  });

  it("moves nothing when the task is already there", () => {
    startUpToDate(inOrder(), 5);

    sync.moveInList(second.id, first.id);
    sync.moveInList(first.id, null);
    sync.moveInList(first.id, "019a8f4e-5c00-7000-8000-0000000000ff");

    expect(household().pushes()).toEqual([]);
  });

  it("orders a task only among those beside it, under the same item", () => {
    const under = { ...third, parentId: first.id, position: "V" };
    startUpToDate([...inOrder().slice(0, 4), itemRow(5, under)], 5);

    sync.moveInList(second.id, under.id);

    expect(household().pushes()).toEqual([]);
  });

  it("puts a task back where it was when the household refuses the move", () => {
    startUpToDate(inOrder(), 5);
    sync.moveInList(third.id, null);
    const push = household().lastPush();

    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "There's no such item." });

    expect(listOf(inbox.id)).toEqual([first.id, second.id, third.id]);
    expect(sync.getState().problems).toEqual([
      "Couldn't save moving “Eggs” in its list: There's no such item.",
    ]);
  });

  it("follows the order the household sends", () => {
    startUpToDate(inOrder(), 5);

    household().update(itemRow(6, { ...first, position: "y" }));

    expect(listOf(inbox.id)).toEqual([second.id, third.id, first.id]);
  });

  it("puts a task moved to another space at the end of that space's list at once", () => {
    const cat = { id: "019a8f4e-5c00-7000-8000-0000000000c4", spaceId: home.id, title: "Cat" };
    startUpToDate([...inOrder(), itemRow(6, { ...cat, position: "V" })], 6);

    sync.moveTask(first.id, home.id);

    expect(listOf(home.id)).toEqual([cat.id, first.id]);
    expect(listOf(inbox.id)).toEqual([second.id, third.id]);
  });

  it("puts a task put under another at the end of the items under it at once", () => {
    const cake = { ...third, parentId: first.id, position: "z" };
    startUpToDate([...inOrder().slice(0, 4), itemRow(5, cake)], 5);

    sync.putUnder(second.id, first.id);

    expect(listOf(inbox.id, first.id)).toEqual([cake.id, second.id]);
  });
});

describe("ticking tasks", () => {
  const task = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: inbox.id, title: "Buy milk" };
  const completion = { id: "019a8f4e-5c00-7000-8000-0000000000e1", itemId: task.id };

  function completions() {
    return [...sync.getState().completions.values()].map(({ itemId, doneBy, occurrence }) => ({
      itemId,
      doneBy,
      occurrence,
    }));
  }

  it("ticks a task at once with a completion of its own, kept once the household commits it", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, task)], 2);
    vi.setSystemTime(Date.UTC(2026, 10, 17, 9, 30));

    sync.tickTask(task.id);

    const [tick] = household().lastPush().changes;
    expect(tick?.change).toEqual({
      case: "taskTick",
      value: expect.objectContaining({ itemId: task.id, occurrence: "" }),
    });
    const ticked = { itemId: task.id, doneBy: me, occurrence: "" };
    expect(completions()).toEqual([ticked]);
    const [shown] = sync.getState().completions.values();
    expect(shown?.doneAt).toEqual(tick?.at);
    const completionId = tick?.change.case === "taskTick" ? tick.change.value.completionId : "";
    expect(shown?.id).toBe(completionId);

    household().update(completionRow(3, { id: completionId, itemId: task.id, doneBy: me }));
    household().commit(household().lastPush(), {}, 3);

    expect(completions()).toEqual([ticked]);
    expect(sync.getState().unsaved).toBe(0);
  });

  it("shows a task ticked twice with one completion", () => {
    startUpToDate(
      [
        spaceRow(1, inbox),
        itemRow(2, task),
        completionRow(3, { ...completion, doneBy: housemate }),
      ],
      3,
    );

    sync.tickTask(task.id);

    expect(completions()).toEqual([{ itemId: task.id, doneBy: housemate, occurrence: "" }]);
  });

  it("unticks a task at once, whoever ticked it", () => {
    startUpToDate(
      [
        spaceRow(1, inbox),
        itemRow(2, task),
        completionRow(3, { ...completion, doneBy: housemate }),
      ],
      3,
    );

    sync.untickTask(task.id);

    expect(
      household()
        .lastPush()
        .changes.map(({ change }) => change),
    ).toEqual([
      { case: "taskUntick", value: expect.objectContaining({ itemId: task.id, occurrence: "" }) },
    ]);
    expect(completions()).toEqual([]);
  });

  it("keeps the completions the household sends, and drops an unticked one", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, task)], 2);

    household().update(completionRow(3, { ...completion, doneBy: housemate }));

    expect(completions()).toEqual([{ itemId: task.id, doneBy: housemate, occurrence: "" }]);

    household().update({
      seq: 4n,
      row: { case: "deleted", value: { kind: RowKind.COMPLETION, id: completion.id } },
    });

    expect(completions()).toEqual([]);
  });

  it("deletes a task with its completions and its body page at once", () => {
    const body = pageRow(4, { id: itemPageId(task.id), kind: PageKind.ITEM, itemId: task.id });
    const done = completionRow(3, { ...completion, doneBy: me });
    startUpToDate([spaceRow(1, inbox), itemRow(2, task), done, body], 4);

    sync.deleteTask(task.id);

    expect(completions()).toEqual([]);
    expect(sync.getState().pages.size).toBe(0);
  });
});

describe("repeating tasks", () => {
  const today = "2026-11-17";
  const task = {
    id: "019a8f4e-5c00-7000-8000-0000000000c1",
    spaceId: inbox.id,
    title: "Put the bins out",
    date: today,
  };
  const bins = { ...task, repeat: "FREQ=WEEKLY;BYDAY=TU", repeatFrom: RepeatFrom.SCHEDULE };

  beforeEach(() => {
    sync = new HouseholdSync({ memberId: me, connect, today: () => today });
  });

  function pushed() {
    return household()
      .lastPush()
      .changes.filter((change) => !onPages(change))
      .map(({ change }) => change);
  }

  function shownTask() {
    const item = sync.getState().items.get(task.id);
    return { date: item?.date, repeat: item?.repeat, repeatFrom: item?.repeatFrom };
  }

  function occurrencesDone() {
    return [...sync.getState().completions.values()].map(({ occurrence }) => occurrence);
  }

  it("sets a task's rule at once, with where its next date comes from", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, task)], 2);

    sync.setRepeat(task.id, { frequency: "daily", interval: 3 }, "completion");

    expect(pushed()).toEqual([
      {
        case: "itemSetRepeat",
        value: expect.objectContaining({
          itemId: task.id,
          repeat: "FREQ=DAILY;INTERVAL=3",
          repeatFrom: RepeatFrom.COMPLETION,
        }),
      },
    ]);
    expect(shownTask()).toEqual({
      date: today,
      repeat: "FREQ=DAILY;INTERVAL=3",
      repeatFrom: RepeatFrom.COMPLETION,
    });
  });

  it("gives a task without a date the rule's first date from today, in the same push", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...task, date: "" })], 2);

    sync.setRepeat(task.id, { frequency: "weekly", interval: 1, days: ["FR"] }, "schedule");

    expect(pushed()).toEqual([
      { case: "itemSetDate", value: expect.objectContaining({ date: "2026-11-20" }) },
      { case: "itemSetRepeat", value: expect.objectContaining({ repeat: "FREQ=WEEKLY;BYDAY=FR" }) },
    ]);
    expect(shownTask().date).toBe("2026-11-20");
  });

  it("stops a task repeating, keeping its date", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, bins)], 2);

    sync.setRepeat(task.id, null, "schedule");

    expect(pushed()).toEqual([
      {
        case: "itemSetRepeat",
        value: expect.objectContaining({ repeat: "", repeatFrom: RepeatFrom.UNSPECIFIED }),
      },
    ]);
    expect(shownTask()).toEqual({ date: today, repeat: "", repeatFrom: RepeatFrom.UNSPECIFIED });
  });

  it("ticks a repeating task's occurrence, and moves it to its next date at once", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, bins)], 2);

    sync.tickTask(task.id);

    expect(pushed()).toEqual([
      {
        case: "taskTick",
        value: expect.objectContaining({ occurrence: today, nextDate: "2026-11-24" }),
      },
    ]);
    expect(occurrencesDone()).toEqual([today]);
    expect(shownTask().date).toBe("2026-11-24");
  });

  it("skips what was missed when ticking an overdue task on its schedule", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...bins, date: "2026-11-03" })], 2);

    sync.tickTask(task.id);

    expect(pushed()).toEqual([
      {
        case: "taskTick",
        value: expect.objectContaining({ occurrence: "2026-11-03", nextDate: "2026-11-24" }),
      },
    ]);
  });

  it("counts the next date from today when a task repeats from completion", () => {
    const plants = { ...task, date: "2026-11-10", repeat: "FREQ=DAILY;INTERVAL=3" };
    startUpToDate(
      [spaceRow(1, inbox), itemRow(2, { ...plants, repeatFrom: RepeatFrom.COMPLETION })],
      2,
    );

    sync.tickTask(task.id);

    expect(shownTask().date).toBe("2026-11-20");
  });

  it("unticks an occurrence done before, and puts the task back on it at once", () => {
    const done = completionRow(3, {
      id: "019a8f4e-5c00-7000-8000-0000000000e1",
      itemId: task.id,
      doneBy: housemate,
      occurrence: today,
    });
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...bins, date: "2026-11-24" }), done], 3);

    sync.untickTask(task.id, today);

    expect(pushed()).toEqual([
      { case: "taskUntick", value: expect.objectContaining({ occurrence: today }) },
    ]);
    expect(occurrencesDone()).toEqual([]);
    expect(shownTask().date).toBe(today);
  });

  it("ticks a bill paid by hand as a repeating task, moving it to its next due date with nothing on the calendar", () => {
    const budget = { id: "019a8f4e-5c00-7000-8000-0000000000b4", name: "Budget" };
    const value = {
      ...task,
      spaceId: budget.id,
      title: "Electricity",
      kind: ItemKind.BUDGET,
      budgetKind: BudgetKind.EXPENSE,
      amount: 12000n,
      repeat: "FREQ=MONTHLY",
      repeatFrom: RepeatFrom.SCHEDULE,
      paidByHand: true,
    };
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, { ...budget, kind: SpaceKind.BUDGET }),
        { seq: 3n, row: { case: "item", value } },
      ],
      3,
    );

    sync.tickTask(task.id);

    expect(
      household()
        .lastPush()
        .changes.map(({ change }) => change),
    ).toEqual([
      {
        case: "taskTick",
        value: expect.objectContaining({ occurrence: today, nextDate: "2026-12-17" }),
      },
    ]);
    expect(occurrencesDone()).toEqual([today]);
    expect(shownTask().date).toBe("2026-12-17");
  });

  it("shows the household's date once it commits a tick that didn't move the task", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, bins)], 2);
    sync.tickTask(task.id);

    household().commit(household().lastPush(), {}, 3);

    expect(shownTask().date).toBe(today);
  });
});

describe("nesting tasks", () => {
  const party = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: inbox.id, title: "Party" };
  const food = { id: "019a8f4e-5c00-7000-8000-0000000000c2", spaceId: inbox.id, title: "Food" };
  const cake = { id: "019a8f4e-5c00-7000-8000-0000000000c3", spaceId: inbox.id, title: "Cake" };
  const partyBody = itemPageId(party.id);
  const foodBody = itemPageId(food.id);

  function bodyPageRow(seq: number, itemId: string) {
    return pageRow(seq, { id: itemPageId(itemId), kind: PageKind.ITEM, itemId });
  }

  function stickerId(seq: number) {
    return `019a8f4e-5c00-7000-8000-0000000000${seq}`;
  }

  function stuck(seq: number, itemId: string, pageId: string) {
    return stickerRow(seq, { id: stickerId(seq), pageId, itemId });
  }

  function changesIn(push: Push) {
    return push.changes.map(({ change }) => ({ case: change.case, value: change.value }));
  }

  function shown(itemId: string) {
    const item = sync.getState().items.get(itemId);
    return { spaceId: item?.spaceId, parentId: item?.parentId };
  }

  function itemsStuckOn(pageId: string) {
    return stickersOn(pageId, sync.getState().stickers.values()).map(({ itemId }) => itemId);
  }

  const nested = () => [
    spaceRow(1, inbox),
    spaceRow(2, home),
    itemRow(4, party),
    itemRow(5, { ...food, parentId: party.id }),
    itemRow(6, { ...cake, parentId: food.id }),
    bodyPageRow(7, party.id),
    bodyPageRow(8, food.id),
    stuck(11, food.id, partyBody),
    stuck(12, cake.id, foodBody),
  ];

  it("puts a task under another at once, with no sticker, as the task holds it in its document", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(4, party), itemRow(6, cake)], 6);

    sync.putUnder(cake.id, party.id);

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "itemSetParent",
        value: expect.objectContaining({ itemId: cake.id, parentId: party.id }),
      },
    ]);
    expect(shown(cake.id)).toEqual({ spaceId: inbox.id, parentId: party.id });
    expect(listOf(inbox.id)).toEqual([party.id]);
    expect(sync.getState().pages.has(partyBody)).toBe(false);
  });

  it("undoes all of an action the household refuses, saying once that it couldn't be saved", () => {
    startUpToDate(nested(), 12);
    sync.putUnder(food.id, null);
    const push = household().lastPush();

    const reason = "There's no such sticker.";
    household().commit(
      push,
      Object.fromEntries(push.changes.map(({ changeId }) => [changeId, reason])),
    );

    expect(shown(food.id)).toEqual({ spaceId: inbox.id, parentId: party.id });
    expect(itemsStuckOn(partyBody)).toEqual([food.id]);
    expect(listOf(inbox.id)).toEqual([party.id]);
    expect(sync.getState()).toMatchObject({
      unsaved: 0,
      problems: [`Couldn't save taking out “Food”: ${reason}`],
    });
  });

  it("takes a task out, back at the end of its space's list, at once", () => {
    startUpToDate(nested(), 12);

    sync.putUnder(food.id, null);

    expect(changesIn(household().lastPush()).map((change) => change.case)).toEqual([
      "itemSetParent",
      "stickerRemove",
    ]);
    expect(shown(food.id)).toEqual({ spaceId: inbox.id, parentId: "" });
    expect(listOf(inbox.id)).toEqual([party.id, food.id]);
    expect(itemsStuckOn(partyBody)).toEqual([]);
  });

  it("moves a task put under one in another space there at once, with everything under it", () => {
    const shopping = {
      id: "019a8f4e-5c00-7000-8000-0000000000c4",
      spaceId: home.id,
      title: "Shop",
    };
    startUpToDate([...nested(), itemRow(13, shopping)], 13);

    sync.putUnder(food.id, shopping.id);

    expect(shown(food.id)).toEqual({ spaceId: home.id, parentId: shopping.id });
    expect(shown(cake.id)).toEqual({ spaceId: home.id, parentId: food.id });
  });

  it("does nothing when a task is already under that parent", () => {
    startUpToDate(nested(), 12);

    sync.putUnder(food.id, party.id);

    expect(household().pushes()).toEqual([]);
  });

  it("adds a task at the end of what's under another, in its space, with no sticker", () => {
    startUpToDate(nested(), 12);

    const added = sync.addTaskUnder(party.id, "  Drinks ");

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "itemCreate",
        value: expect.objectContaining({ itemId: added, spaceId: inbox.id, title: "Drinks" }),
      },
      {
        case: "itemSetParent",
        value: expect.objectContaining({ itemId: added, parentId: party.id }),
      },
    ]);
    expect(listOf(inbox.id, party.id)).toEqual([food.id, added]);
  });

  it("adds a task under a note with its sticker in the next free spot of the note's first page", () => {
    const list: RowInit = {
      seq: 4n,
      row: { case: "item", value: { ...party, kind: ItemKind.NOTE } },
    };
    startUpToDate(
      nested().map((row) => (row.seq === 4n ? list : row)),
      12,
    );

    const added = sync.addTaskUnder(party.id, "Drinks");

    expect(changesIn(household().lastPush())).toEqual([
      expect.objectContaining({ case: "itemCreate" }),
      expect.objectContaining({ case: "itemSetParent" }),
      {
        case: "stickerPlace",
        value: expect.objectContaining({
          pageId: partyBody,
          itemId: added,
          y: 48 + itemStickerSize.height + stickerGap,
        }),
      },
    ]);
    expect(itemsStuckOn(partyBody)).toEqual([food.id, added]);
  });

  it("takes a task out of its parent before moving it to another space", () => {
    startUpToDate(nested(), 12);

    sync.moveTask(food.id, home.id);

    expect(changesIn(household().lastPush()).slice(0, 3)).toEqual([
      { case: "itemSetParent", value: expect.objectContaining({ itemId: food.id, parentId: "" }) },
      { case: "itemMove", value: expect.objectContaining({ itemId: food.id, spaceId: home.id }) },
      { case: "stickerRemove", value: expect.anything() },
    ]);
    expect(shown(food.id)).toEqual({ spaceId: home.id, parentId: "" });
    expect(shown(cake.id)).toEqual({ spaceId: home.id, parentId: food.id });
    expect(itemsStuckOn(partyBody)).toEqual([]);
  });

  it("moves a task with everything under it at once", () => {
    startUpToDate(nested(), 12);

    sync.moveTask(party.id, home.id);

    for (const { id } of [party, food, cake]) expect(shown(id).spaceId).toBe(home.id);
  });

  it("deletes a task with everything under it, the deepest first", () => {
    startUpToDate(nested(), 12);

    sync.deleteTask(party.id, "delete");

    const deleted = household()
      .pushes()
      .flatMap(({ changes }) => changes)
      .map(({ change }) => (change.case === "itemDelete" ? change.value.itemId : null));
    expect(deleted).toEqual([cake.id, food.id, party.id]);
    expect(household().pushes()).toHaveLength(1);
    expect(
      new Set(
        household()
          .lastPush()
          .changes.map(({ actionId }) => actionId),
      ).size,
    ).toBe(1);
    expect(sync.getState().items.size).toBe(0);
  });

  it("moves the items under a deleted task up to its own parent, into that one's document", () => {
    startUpToDate(nested(), 12);

    sync.deleteTask(food.id, "move-up");

    expect(shown(cake.id)).toEqual({ spaceId: inbox.id, parentId: party.id });
    expect(sync.getState().items.has(food.id)).toBe(false);
    expect(itemsStuckOn(partyBody)).toEqual([]);
  });

  it("deletes a task and moves the items under it in one action, which stands or falls whole", () => {
    const candles = { id: "019a8f4e-5c00-7000-8000-0000000000c5", spaceId: inbox.id };
    startUpToDate(
      [
        ...nested(),
        itemRow(13, { ...candles, title: "Candles", parentId: food.id }),
        stuck(14, candles.id, foodBody),
      ],
      14,
    );

    sync.deleteTask(food.id, "move-up");

    expect(household().pushes()).toHaveLength(1);
    const push = household().lastPush();
    expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
    expect(changesIn(push)).toEqual(
      expect.arrayContaining([
        { case: "itemDelete", value: expect.objectContaining({ itemId: food.id }) },
        ...[cake.id, candles.id].map((itemId) => ({
          case: "itemSetParent",
          value: expect.objectContaining({ itemId, parentId: party.id }),
        })),
      ]),
    );
    expect(listOf(inbox.id, party.id)).toEqual([cake.id, candles.id]);

    household().commit(
      push,
      Object.fromEntries(push.changes.map(({ changeId }) => [changeId, "No."])),
    );

    expect(shown(food.id)).toEqual({ spaceId: inbox.id, parentId: party.id });
    expect(shown(cake.id)).toEqual({ spaceId: inbox.id, parentId: food.id });
    expect(shown(candles.id)).toEqual({ spaceId: inbox.id, parentId: food.id });
    expect(sync.getState().problems).toEqual(["Couldn't save deleting “Food”: No."]);
  });

  it("gives each item moved up from a deleted task onto a note a spot of its own on its page", () => {
    const candles = { id: "019a8f4e-5c00-7000-8000-0000000000c5", spaceId: inbox.id };
    const list: RowInit = {
      seq: 4n,
      row: { case: "item", value: { ...party, kind: ItemKind.NOTE } },
    };
    startUpToDate(
      [
        ...nested().map((row) => (row.seq === 4n ? list : row)),
        itemRow(13, { ...candles, title: "Candles", parentId: food.id }),
        stuck(14, candles.id, foodBody),
      ],
      14,
    );

    sync.deleteTask(food.id, "move-up");

    expect(itemsStuckOn(partyBody)).toEqual([cake.id, candles.id]);
    const spots = stickersOn(partyBody, sync.getState().stickers.values()).map(
      ({ x, y }) => `${x},${y}`,
    );
    expect(new Set(spots).size).toBe(2);
  });

  it("keeps the sticker an item moved up from a deleted task already has on its new parent's body page", () => {
    startUpToDate([...nested(), stuck(13, cake.id, partyBody)], 13);

    sync.deleteTask(food.id, "move-up");

    expect(shown(cake.id)).toEqual({ spaceId: inbox.id, parentId: party.id });
    expect(stickersOn(partyBody, sync.getState().stickers.values()).map(({ id }) => id)).toEqual([
      stickerId(13),
    ]);
  });

  it("moves the items under a deleted task to the end of its space's list", () => {
    startUpToDate(nested(), 12);

    sync.deleteTask(food.id, "to-top");

    expect(shown(cake.id)).toEqual({ spaceId: inbox.id, parentId: "" });
    expect(listOf(inbox.id)).toEqual([party.id, cake.id]);
    const sent = household()
      .pushes()
      .flatMap(({ changes }) => changes);
    expect(new Set(sent.map(({ actionId }) => actionId)).size).toBe(1);
  });

  it("ticks a task and the tasks under it in one push", () => {
    startUpToDate(nested(), 12);

    sync.tickTasks([party.id, food.id, cake.id]);

    expect(household().pushes()).toHaveLength(1);
    expect(
      changesIn(household().lastPush()).map(({ value }) =>
        value && "completionId" in value ? value.itemId : null,
      ),
    ).toEqual([party.id, food.id, cake.id]);
  });

  it("writes a task's document as one action: lines of text, tasks under it and their titles", () => {
    startUpToDate(
      [
        spaceRow(1, inbox),
        itemRow(4, party),
        itemRow(5, { ...cake, parentId: party.id, position: "M" }),
      ],
      5,
    );

    const waiting = sync.writeDocument(party.id, [
      { id: "019a8f4e-5c00-7000-8000-0000000000e1", kind: "heading3", depth: 0, text: "Food" },
      { id: cake.id, kind: "task", depth: 0, text: "Bake the cake" },
      { id: "019a8f4e-5c00-7000-8000-0000000000e2", kind: "task", depth: 0, text: "Drinks" },
      { id: "019a8f4e-5c00-7000-8000-0000000000e3", kind: "task", depth: 0, text: "" },
    ]);

    const push = household().lastPush();
    expect(changesIn(push).map(({ case: kind }) => kind)).toEqual([
      "itemSetTitle",
      "listLineCreate",
      "itemCreate",
      "itemSetParent",
      "itemSetPosition",
    ]);
    expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
    expect(waiting.map(({ line, after }) => [line.id, after])).toEqual([
      ["019a8f4e-5c00-7000-8000-0000000000e3", "019a8f4e-5c00-7000-8000-0000000000e2"],
    ]);
    const state = sync.getState();
    expect(state.items.get(cake.id)?.title).toBe("Bake the cake");
    expect(state.items.get("019a8f4e-5c00-7000-8000-0000000000e2")).toMatchObject({
      title: "Drinks",
      parentId: party.id,
    });
    expect(state.listLines.get("019a8f4e-5c00-7000-8000-0000000000e1")).toMatchObject({
      parentId: party.id,
      markdown: "### Food",
    });
  });

  it("keeps a task with anything under it when its line is typed away", () => {
    startUpToDate(
      nested().map((row) =>
        row.seq === 5n ? itemRow(5, { ...food, parentId: party.id, position: "M" }) : row,
      ),
      12,
    );

    sync.writeDocument(party.id, []);

    expect(household().pushes()).toEqual([]);
    expect(sync.getState().items.has(food.id)).toBe(true);
  });

  it("changes a line of a document as Markdown, and nothing when it's the same", () => {
    const lineId = "019a8f4e-5c00-7000-8000-0000000000e1";
    const line: RowInit = {
      seq: 5n,
      row: {
        case: "listLine",
        value: {
          id: lineId,
          spaceId: inbox.id,
          parentId: party.id,
          position: "M",
          markdown: "Food",
        },
      },
    };
    startUpToDate([spaceRow(1, inbox), itemRow(4, party), line], 5);

    sync.editLine(lineId, "Food");
    sync.editLine(lineId, "**Food**");

    expect(household().pushes()).toHaveLength(1);
    expect(changesIn(household().lastPush())).toEqual([
      { case: "listLineEdit", value: expect.objectContaining({ lineId, markdown: "**Food**" }) },
    ]);
    expect(sync.getState().listLines.get(lineId)?.markdown).toBe("**Food**");
  });
});

describe("notes", () => {
  const party = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: inbox.id, title: "Party" };
  const ideas = { id: "019a8f4e-5c00-7000-8000-0000000000c2", spaceId: inbox.id, title: "Ideas" };
  const added = "019a8f4e-5c00-7000-8000-0000000000d1";
  const group = { id: "019a8f4e-5c00-7000-8000-0000000000e1", pageId: added, x: 48, y: 60 };
  const onAdded = "019a8f4e-5c00-7000-8000-0000000000f1";
  const inkOnAdded = "019a8f4e-5c00-7000-8000-0000000000f2";

  function noteRow(seq: number, note: typeof ideas & { parentId?: string }): RowInit {
    return { seq: BigInt(seq), row: { case: "item", value: { kind: ItemKind.NOTE, ...note } } };
  }

  function changesIn(push: Push) {
    return push.changes.map(({ change }) => ({ case: change.case, value: change.value }));
  }

  const withNote = () => [
    spaceRow(1, inbox),
    spaceRow(2, home),
    itemRow(4, party),
    noteRow(5, ideas),
    pageRow(6, { id: added, kind: PageKind.ITEM, itemId: ideas.id }),
    { seq: 7n, row: { case: "textGroup", value: { ...group, width: 300 } } } satisfies RowInit,
  ];

  it("makes an untitled note from an empty title, and clears a note's title", () => {
    startUpToDate(withNote(), 8);

    const noteId = sync.addNote(home.id, "  ");
    const made = changesIn(household().lastPush());
    sync.setTitle(noteId, "Garden plans");
    sync.setTitle(noteId, " ");

    expect(made).toEqual([
      {
        case: "itemCreate",
        value: expect.objectContaining({ itemId: noteId, kind: ItemKind.NOTE, title: "" }),
      },
    ]);
    expect(changesIn(household().lastPush())).toEqual([
      { case: "itemSetTitle", value: expect.objectContaining({ itemId: noteId, title: "" }) },
    ]);
    expect(sync.getState().items.get(noteId)?.title).toBe("");
  });

  it("makes a note with its title at once, whose first page waits for what's put on it", () => {
    startUpToDate(withNote(), 8);

    const noteId = sync.addNote(home.id, " Garden plans ");

    const push = household().lastPush();
    expect(changesIn(push)).toEqual([
      {
        case: "itemCreate",
        value: expect.objectContaining({
          itemId: noteId,
          kind: ItemKind.NOTE,
          spaceId: home.id,
          title: "Garden plans",
          date: "",
        }),
      },
    ]);
    expect(sync.getState().items.get(noteId)).toMatchObject({
      kind: ItemKind.NOTE,
      spaceId: home.id,
      title: "Garden plans",
      createdBy: me,
    });

    sync.addText(itemPageId(noteId), { x: 40, y: 40 }, 300, "Tulips");

    expect(changesIn(household().lastPush()).map(({ case: kind }) => kind)).toEqual([
      "pageCreate",
      "textGroupCreate",
      "textBlockCreate",
    ]);
  });

  it("makes nothing for a fresh page until something is put on it", () => {
    startUpToDate();
    const pushed = household().pushes().length;

    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: home.id });

    expect(household().pushes().length).toBe(pushed);
    expect(sync.getState().items.has(noteId)).toBe(false);
    expect(sync.freshNoteOf(noteId)).toEqual({ spaceId: home.id });
  });

  it.each<[string, (pageId: string) => void, string[]]>([
    [
      "text",
      (pageId) => sync.addText(pageId, { x: 40, y: 40 }, 300, "Seeds to swap"),
      ["textGroupCreate", "textBlockCreate"],
    ],
    [
      "a stroke",
      (pageId) =>
        sync.addStroke(pageId, {
          drawnAt: Date.now(),
          input: Input.PENCIL,
          tool: Tool.PEN,
          colour: 0x1a1a1a,
          size: 2,
          samples: { x: [40, 41.5], y: [60, 62.25], time: [0, 4] },
        }),
      ["strokeAdd"],
    ],
    ["a task's sticker", (pageId) => sync.stickOnPage(pageId, party.id), ["stickerPlace"]],
  ])(
    "makes a fresh page's note, its first page and %s first put on it in one action",
    (_, put, kinds) => {
      startUpToDate(withNote(), 8);
      const noteId = newId();
      sync.startFreshNote({ noteId, spaceId: home.id });

      put(itemPageId(noteId));

      const push = household().lastPush();
      expect(changesIn(push).map(({ case: kind }) => kind)).toEqual([
        "itemCreate",
        "pageCreate",
        ...kinds,
      ]);
      expect(changesIn(push)[0]?.value).toMatchObject({
        itemId: noteId,
        kind: ItemKind.NOTE,
        spaceId: home.id,
        title: "",
      });
      expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
      expect(sync.getState().items.get(noteId)).toMatchObject({
        kind: ItemKind.NOTE,
        spaceId: home.id,
        createdBy: me,
      });
      expect(sync.getState().pages.get(itemPageId(noteId))?.changedAt).toBeDefined();
    },
  );

  it("puts the next thing on a fresh page's note without making it again", () => {
    startUpToDate();
    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: home.id });
    sync.addText(itemPageId(noteId), { x: 40, y: 40 }, 300, "Seeds to swap");

    sync.addText(itemPageId(noteId), { x: 40, y: 200 }, 300, "Bulbs");

    expect(changesIn(household().lastPush()).map(({ case: kind }) => kind)).toEqual([
      "textGroupCreate",
      "textBlockCreate",
    ]);
  });

  it("makes a fresh page's note with the title it's given, its page once something is put on it", () => {
    startUpToDate();
    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: home.id });

    sync.setTitle(noteId, "  Seeds to swap ");

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "itemCreate",
        value: expect.objectContaining({
          itemId: noteId,
          kind: ItemKind.NOTE,
          spaceId: home.id,
          title: "Seeds to swap",
        }),
      },
    ]);
    expect(sync.getState().items.get(noteId)?.title).toBe("Seeds to swap");

    sync.addText(itemPageId(noteId), { x: 40, y: 40 }, 300, "Tulips");

    expect(changesIn(household().lastPush()).map(({ case: kind }) => kind)).toEqual([
      "pageCreate",
      "textGroupCreate",
      "textBlockCreate",
    ]);
  });

  it("moves a fresh page's note to another space without making it, and makes it there once something is put on it", () => {
    startUpToDate();
    const pushed = household().pushes().length;
    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: inbox.id });
    const listener = vi.fn();
    sync.subscribe(listener);

    sync.moveNote(noteId, home.id);

    expect(household().pushes().length).toBe(pushed);
    expect(sync.getState().items.has(noteId)).toBe(false);
    expect(sync.freshNoteOf(noteId)).toEqual({ spaceId: home.id });
    expect(listener).toHaveBeenCalled();

    sync.setTitle(noteId, "Seeds to swap");

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "itemCreate",
        value: expect.objectContaining({ itemId: noteId, kind: ItemKind.NOTE, spaceId: home.id }),
      },
    ]);
  });

  it("tells subscribers nothing when a fresh page's note is moved to the space it's in", () => {
    startUpToDate();
    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: home.id });
    const listener = vi.fn();
    sync.subscribe(listener);

    sync.moveNote(noteId, home.id);

    expect(listener).not.toHaveBeenCalled();
    expect(sync.freshNoteOf(noteId)).toEqual({ spaceId: home.id });
  });

  it("makes nothing for a fresh page's note given an empty title", () => {
    startUpToDate();
    const pushed = household().pushes().length;
    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: home.id });

    sync.setTitle(noteId, "  ");

    expect(household().pushes().length).toBe(pushed);
    expect(sync.getState().items.has(noteId)).toBe(false);
  });

  it.each<[string, () => void]>([
    [
      "adding and editing a paragraph",
      () => {
        sync.editBlock(sync.addBlock(group.id, null, "Plant garlic"), "Plant garlic and onions");
      },
    ],
    ["moving text", () => sync.moveTextGroup(group.id, 80, 90)],
    ["resizing text", () => sync.resizeTextGroup(group.id, 200)],
    ["deleting text", () => sync.deleteTextGroup(group.id)],
    ["moving a sticker", () => sync.moveSticker(onAdded, 120, 140)],
    ["taking a sticker off", () => sync.takeOffPage(onAdded)],
    ["erasing ink", () => sync.eraseStrokes([inkOnAdded])],
  ])(
    "shows a page as changed when this device is %s on it, before the household says so",
    (_, write) => {
      startUpToDate(
        [
          ...withNote(),
          stickerRow(8, {
            id: onAdded,
            pageId: added,
            itemId: party.id,
            kind: StickerKind.TASK,
          }),
        ],
        8,
      );
      sync.followInk(added);
      const ink = {
        id: inkOnAdded,
        pageId: added,
        drawnBy: me,
        input: Input.PENCIL,
        tool: Tool.PEN,
        colour: 0x1a1a1a,
        size: 2,
        samples: encodeSamples({ x: [40, 41.5], y: [60, 62.25], time: [0, 4] }),
      };
      household().inkReply(added, [{ seq: 9n, row: { case: "stroke", value: ink } }], 9);
      const before = Date.now();

      write();

      const changedAt = sync.getState().pages.get(added)?.changedAt;
      expect(changedAt && timestampMs(changedAt)).toBeGreaterThanOrEqual(before);
    },
  );

  it("adds a page to a note, with an id of its own, and shows it at once", () => {
    startUpToDate(withNote(), 8);

    const pageId = sync.addNotePage(ideas.id);

    expect(pageId).not.toBe(added);
    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "pageCreate",
        value: expect.objectContaining({
          pageId,
          kind: PageKind.ITEM,
          itemId: ideas.id,
          ...a4Portrait,
        }),
      },
    ]);
    expect(sync.getState().pages.get(pageId)).toMatchObject({ itemId: ideas.id });
  });

  it("deletes a page added to a note with its text at once", () => {
    startUpToDate(withNote(), 8);

    sync.deleteNotePage(added);

    expect(changesIn(household().lastPush())).toEqual([
      { case: "pageDelete", value: expect.objectContaining({ pageId: added }) },
    ]);
    expect(sync.getState().pages.has(added)).toBe(false);
    expect(sync.getState().textGroups.has(group.id)).toBe(false);
  });

  it("puts a note under a task with no sticker, as the task holds it in its document", () => {
    startUpToDate(withNote(), 8);

    sync.putUnder(ideas.id, party.id);

    expect(changesIn(household().lastPush()).map(({ case: kind }) => kind)).toEqual([
      "itemSetParent",
    ]);
    expect(sync.getState().items.get(ideas.id)?.parentId).toBe(party.id);
  });

  it("takes a note out of a task, back at the end of its space's list, with no sticker", () => {
    const onBody = "019a8f4e-5c00-7000-8000-0000000000f2";
    startUpToDate(
      [
        ...withNote(),
        pageRow(9, { id: itemPageId(party.id), kind: PageKind.ITEM, itemId: party.id }),
        noteRow(10, { ...ideas, parentId: party.id }),
        stickerRow(11, {
          id: onBody,
          pageId: itemPageId(party.id),
          itemId: ideas.id,
          kind: StickerKind.NOTE,
        }),
      ],
      11,
    );

    sync.putUnder(ideas.id, null);

    expect(changesIn(household().lastPush()).map(({ case: kind }) => kind)).toEqual([
      "itemSetParent",
      "stickerRemove",
    ]);
    expect(sync.getState().stickers.size).toBe(0);
    expect(listOf(inbox.id)).toEqual([party.id, ideas.id]);
  });

  it("says a refused rename was a note's", () => {
    startUpToDate(withNote(), 8);
    sync.setTitle(ideas.id, " Recipes ");
    const push = household().lastPush();

    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "No." });

    expect(sync.getState().problems).toEqual(["Couldn't save renaming a note to “Recipes”: No."]);
    expect(sync.getState().items.get(ideas.id)?.title).toBe(ideas.title);
  });

  it("takes a note out of its task before moving it, peeling its sticker off the task's page", () => {
    const onBody = "019a8f4e-5c00-7000-8000-0000000000f2";
    startUpToDate(
      [
        ...withNote(),
        pageRow(9, { id: itemPageId(party.id), kind: PageKind.ITEM, itemId: party.id }),
        noteRow(10, { ...ideas, parentId: party.id }),
        stickerRow(11, {
          id: onBody,
          pageId: itemPageId(party.id),
          itemId: ideas.id,
          kind: StickerKind.NOTE,
        }),
      ],
      11,
    );

    sync.moveNote(ideas.id, home.id);

    expect(changesIn(household().lastPush())).toEqual([
      { case: "itemSetParent", value: expect.objectContaining({ itemId: ideas.id, parentId: "" }) },
      { case: "itemMove", value: expect.objectContaining({ itemId: ideas.id, spaceId: home.id }) },
      { case: "stickerRemove", value: expect.objectContaining({ stickerId: onBody }) },
    ]);
    expect(sync.getState().stickers.has(onBody)).toBe(false);
  });

  it("moves a note to another space with no sticker there", () => {
    startUpToDate(withNote(), 8);

    sync.moveNote(ideas.id, home.id);

    expect(changesIn(household().lastPush())).toEqual([
      { case: "itemMove", value: expect.objectContaining({ itemId: ideas.id, spaceId: home.id }) },
    ]);
    expect(sync.getState().items.get(ideas.id)?.spaceId).toBe(home.id);
  });

  it("sticks a task on a note's first page below its head, making the page in the same push, and shows it at once", () => {
    startUpToDate(withNote(), 8);

    sync.stickOnPage(itemPageId(ideas.id), party.id);

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "pageCreate",
        value: expect.objectContaining({
          pageId: itemPageId(ideas.id),
          kind: PageKind.ITEM,
          itemId: ideas.id,
        }),
      },
      {
        case: "stickerPlace",
        value: expect.objectContaining({
          pageId: itemPageId(ideas.id),
          x: pageMargin,
          y: noteHeadRoom,
          kind: StickerKind.TASK,
          itemId: party.id,
        }),
      },
    ]);
    expect(
      stickersOn(itemPageId(ideas.id), sync.getState().stickers.values()).map((s) => s.itemId),
    ).toEqual([party.id]);
  });

  it("sticks a note on a task's body page at its top margin, as it prints no head", () => {
    startUpToDate(withNote(), 8);

    sync.stickOnPage(itemPageId(party.id), ideas.id);

    const placed = changesIn(household().lastPush()).find(
      (change) => change.case === "stickerPlace",
    );
    expect(placed?.value).toMatchObject({ x: pageMargin, y: pageMargin });
  });

  it("sticks a task on a fresh page below its head", () => {
    startUpToDate(withNote(), 8);
    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: home.id });

    sync.stickOnPage(itemPageId(noteId), party.id);

    const placed = changesIn(household().lastPush()).find(
      (change) => change.case === "stickerPlace",
    );
    expect(placed?.value).toMatchObject({ x: pageMargin, y: noteHeadRoom });
  });

  it("sticks a task on an empty page added to a note at its top margin, as it prints no head", () => {
    startUpToDate(withNote(), 8);

    sync.stickOnPage(added, party.id);

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "stickerPlace",
        value: expect.objectContaining({ pageId: added, x: pageMargin, y: pageMargin }),
      },
    ]);
  });

  it("sticks a task where it's put on a page, kept on the page", () => {
    startUpToDate(withNote(), 8);

    sync.stickOnPage(added, party.id, { x: 200, y: 300 });
    const first = changesIn(household().lastPush());
    sync.stickOnPage(added, party.id, { x: -40, y: 5000 });

    expect(first).toEqual([
      {
        case: "stickerPlace",
        value: expect.objectContaining({ pageId: added, itemId: party.id, x: 200, y: 300 }),
      },
    ]);
    const size = stickerSize(StickerKind.TASK, added);
    expect(changesIn(household().lastPush())[0]?.value).toMatchObject({
      x: 0,
      y: a4Portrait.height - size.height,
    });
  });

  it("makes a task on a fresh page and sticks it where it's put, with the page's note, in one action", () => {
    startUpToDate(withNote(), 8);
    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: home.id });

    const taskId = sync.stickNew(
      itemPageId(noteId),
      { x: 120, y: 240 },
      {
        kind: "task",
        spaceId: home.id,
        title: " Buy compost ",
      },
    );

    const push = household().lastPush();
    expect(changesIn(push)).toEqual([
      {
        case: "itemCreate",
        value: expect.objectContaining({ itemId: noteId, kind: ItemKind.NOTE }),
      },
      { case: "pageCreate", value: expect.objectContaining({ pageId: itemPageId(noteId) }) },
      {
        case: "itemCreate",
        value: expect.objectContaining({
          itemId: taskId,
          kind: ItemKind.TASK,
          spaceId: home.id,
          title: "Buy compost",
        }),
      },
      {
        case: "stickerPlace",
        value: expect.objectContaining({
          pageId: itemPageId(noteId),
          itemId: taskId,
          kind: StickerKind.TASK,
          x: 120,
          y: 240,
        }),
      },
    ]);
    expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
    expect(sync.getState().items.get(taskId)).toMatchObject({ title: "Buy compost" });
    expect(stickersOn(itemPageId(noteId), sync.getState().stickers.values())).toEqual([
      expect.objectContaining({ itemId: taskId, x: 120, y: 240 }),
    ]);
  });

  it("makes a note and sticks it as a slip on a page that's already made", () => {
    startUpToDate(withNote(), 8);

    const noteId = sync.stickNew(
      added,
      { x: 60, y: 90 },
      {
        kind: "note",
        spaceId: inbox.id,
        title: "Seed swap",
      },
    );

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "itemCreate",
        value: expect.objectContaining({ itemId: noteId, kind: ItemKind.NOTE, title: "Seed swap" }),
      },
      {
        case: "stickerPlace",
        value: expect.objectContaining({ pageId: added, kind: StickerKind.NOTE, x: 60, y: 90 }),
      },
    ]);
  });

  it("puts a task under a note, with its sticker below the head of the note's first page", () => {
    startUpToDate(withNote(), 8);

    sync.putUnder(party.id, ideas.id);

    const placed = changesIn(household().lastPush()).find(
      (change) => change.case === "stickerPlace",
    );
    expect(placed?.value).toMatchObject({
      pageId: itemPageId(ideas.id),
      itemId: party.id,
      x: pageMargin,
      y: noteHeadRoom,
    });
  });

  it("keeps a task's sticker already on a note's first page as its place when it's put under the note, and takes it off when it's taken out", () => {
    const firstPage = itemPageId(ideas.id);
    const reference = "019a8f4e-5c00-7000-8000-0000000000f3";
    startUpToDate(
      [
        ...withNote(),
        pageRow(8, { id: firstPage, kind: PageKind.ITEM, itemId: ideas.id }),
        stickerRow(9, { id: reference, pageId: firstPage, itemId: party.id, y: 300 }),
      ],
      9,
    );

    sync.putUnder(party.id, ideas.id);
    const putUnder = household().lastPush();
    const kept = stickersOn(firstPage, sync.getState().stickers.values());
    sync.putUnder(party.id, null);

    expect(changesIn(putUnder)).toEqual([
      {
        case: "itemSetParent",
        value: expect.objectContaining({ itemId: party.id, parentId: ideas.id }),
      },
    ]);
    expect(kept.map(({ id, y }) => ({ id, y }))).toEqual([{ id: reference, y: 300 }]);
    expect(changesIn(household().lastPush())).toEqual([
      { case: "itemSetParent", value: expect.objectContaining({ itemId: party.id, parentId: "" }) },
      { case: "stickerRemove", value: expect.objectContaining({ stickerId: reference }) },
    ]);
    expect(stickersOn(firstPage, sync.getState().stickers.values())).toEqual([]);
  });

  it("sticks a note on a page added to a note, below what's already stuck there", () => {
    const first = "019a8f4e-5c00-7000-8000-0000000000f3";
    startUpToDate(
      [...withNote(), stickerRow(9, { id: first, pageId: added, itemId: party.id, y: 100 })],
      9,
    );

    sync.stickOnPage(added, ideas.id);

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "stickerPlace",
        value: expect.objectContaining({
          pageId: added,
          x: pageMargin,
          y: 100 + itemStickerSize.height + stickerGap,
          kind: StickerKind.NOTE,
          itemId: ideas.id,
        }),
      },
    ]);
  });

  it("sticks a task on a page below the typed text on it, as tall as the device lays it out", () => {
    sync = new HouseholdSync({
      memberId: me,
      connect,
      textHeight: (_, blocks) => blocks.length * 20,
    });
    const lines = ["Gifts", "Cake"].map((markdown, index) => ({
      seq: BigInt(8 + index),
      row: {
        case: "textBlock",
        value: {
          id: `019a8f4e-5c00-7000-8000-0000000000a${index}`,
          groupId: group.id,
          order: `${index + 1}`,
          markdown,
        },
      },
    })) satisfies RowInit[];
    startUpToDate([...withNote(), ...lines], 9);

    sync.stickOnPage(added, party.id);

    const placed = changesIn(household().lastPush()).find(
      (change) => change.case === "stickerPlace",
    );
    expect(placed?.value).toMatchObject({ pageId: added, x: pageMargin, y: 60 + 40 + stickerGap });
  });

  it("puts a task under a note below the ink the device holds on the note's first page", () => {
    const firstPage = itemPageId(ideas.id);
    const stroke = {
      id: inkOnAdded,
      pageId: firstPage,
      drawnBy: me,
      input: Input.PENCIL,
      tool: Tool.PEN,
      colour: 0x1a1a1a,
      size: 2,
      samples: encodeSamples({ x: [300, 320], y: [150, 180], time: [0, 4] }),
    };
    startUpToDate(
      [...withNote(), pageRow(8, { id: firstPage, kind: PageKind.ITEM, itemId: ideas.id })],
      8,
    );
    sync.followInk(firstPage);
    household().inkReply(firstPage, [{ seq: 9n, row: { case: "stroke", value: stroke } }], 9);

    sync.putUnder(party.id, ideas.id);

    const ink = boundsOf(create(StrokeSchema, stroke));
    const placed = changesIn(household().lastPush()).find(
      (change) => change.case === "stickerPlace",
    );
    expect(placed?.value).toMatchObject({
      pageId: firstPage,
      x: pageMargin,
      y: ink.y + ink.height + stickerGap,
    });
  });

  it("takes a sticker off its page at once, leaving its item as it is", () => {
    const reference = "019a8f4e-5c00-7000-8000-0000000000f3";
    startUpToDate(
      [...withNote(), stickerRow(9, { id: reference, pageId: added, itemId: party.id })],
      9,
    );

    sync.takeOffPage(reference);

    expect(changesIn(household().lastPush())).toEqual([
      { case: "stickerRemove", value: expect.objectContaining({ stickerId: reference }) },
    ]);
    expect(sync.getState().stickers.has(reference)).toBe(false);
    expect(sync.getState().items.get(party.id)).toMatchObject({ title: party.title });
  });

  it("says which sticking couldn't be saved", () => {
    startUpToDate(withNote(), 8);
    sync.stickOnPage(added, party.id);
    const push = household().lastPush();

    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "No." });

    expect(sync.getState().problems).toEqual(["Couldn't save sticking “Party” on a page: No."]);
    expect(stickersOn(added, sync.getState().stickers.values())).toEqual([]);
  });
});

describe("page guides", () => {
  const party = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: home.id, title: "Party" };
  const ideas = { id: "019a8f4e-5c00-7000-8000-0000000000c2", spaceId: home.id, title: "Ideas" };
  const later = { id: "019a8f4e-5c00-7000-8000-0000000000c3", spaceId: home.id, title: "Later" };
  const added = "019a8f4e-5c00-7000-8000-0000000000d1";

  function noteRow(seq: number, note: typeof ideas): RowInit {
    return { seq: BigInt(seq), row: { case: "item", value: { kind: ItemKind.NOTE, ...note } } };
  }

  function changesIn(push: Push) {
    return push.changes.map(({ change }) => ({ case: change.case, value: change.value }));
  }

  const withNotebook = (guides: string) => [
    spaceRow(1, inbox),
    spaceRow(2, home),
    itemRow(3, party),
    noteRow(4, ideas),
    pageRow(5, { id: itemPageId(ideas.id), kind: PageKind.ITEM, itemId: ideas.id }),
    pageRow(6, { id: added, kind: PageKind.ITEM, itemId: ideas.id, guides }),
  ];

  it("draws a page with the guides it was made with, and blank with guides it doesn't know", () => {
    startUpToDate(
      [
        ...withNotebook("grid"),
        pageRow(7, {
          id: itemPageId(party.id),
          kind: PageKind.ITEM,
          itemId: party.id,
          guides: "x",
        }),
      ],
      7,
    );

    expect(sync.guidesOf(added)).toBe("grid");
    expect(sync.guidesOf(itemPageId(ideas.id))).toBe("blank");
    expect(sync.guidesOf(itemPageId(party.id))).toBe("blank");
  });

  it("adds a page to a note with the guides of the note's last page", () => {
    startUpToDate(withNotebook("lines"), 6);

    const pageId = sync.addNotePage(ideas.id);

    expect(changesIn(household().lastPush())).toEqual([
      { case: "pageCreate", value: expect.objectContaining({ pageId, guides: "lines" }) },
    ]);
    expect(sync.guidesOf(pageId)).toBe("lines");
  });

  it("starts a fresh page with the guides of the notebook's last page, and makes it with them", () => {
    startUpToDate(withNotebook("dots"), 6);
    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: home.id });

    expect(sync.guidesOf(itemPageId(noteId))).toBe("dots");
    sync.addText(itemPageId(noteId), { x: 40, y: 120 }, 300, "Seeds to swap");

    const created = changesIn(household().lastPush()).find(
      ({ case: kind }) => kind === "pageCreate",
    );
    expect(created?.value).toMatchObject({ pageId: itemPageId(noteId), guides: "dots" });
    expect(sync.guidesOf(itemPageId(noteId))).toBe("dots");
  });

  it("starts a note's page that isn't made yet with the guides of the nearest page before it that is", () => {
    startUpToDate([...withNotebook("grid"), noteRow(7, later)], 7);

    expect(sync.guidesOf(itemPageId(later.id))).toBe("grid");
  });

  it("starts the first page of an empty notebook, and a task's body page, blank", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, home), itemRow(3, party)], 3);
    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: home.id });

    expect(sync.guidesOf(itemPageId(noteId))).toBe("blank");
    expect(sync.guidesOf(itemPageId(party.id))).toBe("blank");
  });

  it("changes a page's guides at once, and sends the change", () => {
    startUpToDate(withNotebook("dots"), 6);

    sync.setPageGuides(added, "grid");

    expect(changesIn(household().lastPush())).toEqual([
      { case: "pageSetGuides", value: expect.objectContaining({ pageId: added, guides: "grid" }) },
    ]);
    expect(sync.guidesOf(added)).toBe("grid");
  });

  it("makes a task's body page with the guides chosen for it, when nothing is on it yet", () => {
    startUpToDate(withNotebook("dots"), 6);

    sync.setPageGuides(itemPageId(party.id), "lines");

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "pageCreate",
        value: expect.objectContaining({
          pageId: itemPageId(party.id),
          kind: PageKind.ITEM,
          itemId: party.id,
          guides: "lines",
        }),
      },
    ]);
    expect(sync.guidesOf(itemPageId(party.id))).toBe("lines");
  });

  it("keeps the guides chosen for a fresh page, making nothing until something is put on it", () => {
    startUpToDate(withNotebook("dots"), 6);
    const pushed = household().pushes().length;
    const noteId = newId();
    sync.startFreshNote({ noteId, spaceId: home.id });

    sync.setPageGuides(itemPageId(noteId), "grid");

    expect(household().pushes().length).toBe(pushed);
    expect(sync.getState().items.has(noteId)).toBe(false);
    expect(sync.guidesOf(itemPageId(noteId))).toBe("grid");
    sync.addText(itemPageId(noteId), { x: 40, y: 120 }, 300, "Seeds to swap");
    const created = changesIn(household().lastPush()).find(
      ({ case: kind }) => kind === "pageCreate",
    );
    expect(created?.value).toMatchObject({ pageId: itemPageId(noteId), guides: "grid" });
  });

  it("follows the guides another device changed a page to", () => {
    startUpToDate(withNotebook("dots"), 6);

    household().update(
      pageRow(7, { id: added, kind: PageKind.ITEM, itemId: ideas.id, guides: "lines" }),
    );

    expect(sync.guidesOf(added)).toBe("lines");
  });
});

describe("events", () => {
  const personal = {
    id: "019a8f4e-5c00-7000-8000-0000000000a3",
    kind: SpaceKind.PERSONAL,
    ownerId: me,
    name: "Personal",
    calendarMemberId: me,
    calendarState: CalendarState.SYNCING,
  };
  const work = { ...personal, id: "019a8f4e-5c00-7000-8000-0000000000a4", name: "Work" };
  const startsAt = Date.parse("2026-11-20T19:00:00Z");
  const endsAt = Date.parse("2026-11-20T21:00:00Z");
  const dinner = {
    seq: 4n,
    row: {
      case: "item" as const,
      value: {
        id: "019a8f4e-5c00-7000-8000-0000000000e1",
        kind: ItemKind.EVENT,
        spaceId: personal.id,
        title: "Dinner",
        date: "2026-11-20",
        startsAt: timestampFromMs(startsAt),
        endsAt: timestampFromMs(endsAt),
      },
    },
  };
  const dinnerId = dinner.row.value.id;

  function changesIn(push: Push) {
    return push.changes.map(({ change }) => ({ case: change.case, value: change.value }));
  }

  it("adds an event at once, with when it happens, and its stickers on the day it starts here", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal)], 2);

    const itemId = sync.addEvent(personal.id, {
      title: " Dinner ",
      description: "At home",
      time: { allDay: false, startsAt, endsAt },
    });

    const push = household().lastPush();
    expect(changesIn({ ...push, changes: push.changes.filter((each) => !onPages(each)) })).toEqual([
      {
        case: "itemCreate",
        value: expect.objectContaining({
          itemId,
          kind: ItemKind.EVENT,
          spaceId: personal.id,
          title: "Dinner",
          description: "At home",
          startsOn: "",
          endsOn: "",
          startsAt: timestampFromMs(startsAt),
          endsAt: timestampFromMs(endsAt),
        }),
      },
    ]);
    expect(sync.getState().items.get(itemId)).toMatchObject({
      kind: ItemKind.EVENT,
      title: "Dinner",
      createdBy: me,
      startsAt: timestampFromMs(startsAt),
    });
    const [first, last] = [startsAt, endsAt - 1].map((moment) => localToday(new Date(moment)));
    const stickers = [...sync.getState().stickers.values()];
    expect(stickers.map(({ pageId, occurrence, kind }) => [pageId, occurrence, kind])).toEqual(
      [...new Set([first, last])].map((day) => [dayPageId(day ?? ""), day, StickerKind.EVENT]),
    );
  });

  it("changes an event's description at once", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal), dinner], 4);

    sync.setDescription(dinnerId, "Bring the wine");

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "itemSetDescription",
        value: expect.objectContaining({ itemId: dinnerId, description: "Bring the wine" }),
      },
    ]);
    expect(sync.getState().items.get(dinnerId)).toMatchObject({ description: "Bring the wine" });
  });

  it("makes an event stuck on a note's page, with its stickers on its days too, in one action", () => {
    const note = {
      id: "019a8f4e-5c00-7000-8000-0000000000c2",
      spaceId: personal.id,
      title: "Plans",
    };
    const notePage = itemPageId(note.id);
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, personal),
        { seq: 3n, row: { case: "item", value: { kind: ItemKind.NOTE, ...note } } },
        pageRow(4, { id: notePage, kind: PageKind.ITEM, itemId: note.id }),
      ],
      4,
    );

    const itemId = sync.stickNew(
      notePage,
      { x: 80, y: 160 },
      {
        kind: "event",
        spaceId: personal.id,
        title: "Dinner",
        time: { allDay: false, startsAt, endsAt },
      },
    );

    const push = household().lastPush();
    expect(changesIn(push)[0]).toEqual({
      case: "itemCreate",
      value: expect.objectContaining({
        itemId,
        kind: ItemKind.EVENT,
        title: "Dinner",
        startsAt: timestampFromMs(startsAt),
      }),
    });
    expect(changesIn(push).at(-1)).toEqual({
      case: "stickerPlace",
      value: expect.objectContaining({ pageId: notePage, kind: StickerKind.EVENT, x: 80, y: 160 }),
    });
    expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
    const pages = [...sync.getState().stickers.values()].map(({ pageId }) => pageId);
    expect(pages).toContain(notePage);
    expect(pages).toContain(dayPageId(localToday(new Date(startsAt))));
  });

  it("changes when an event happens at once, from times to all day", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal), dinner], 4);

    sync.setEventTime(dinnerId, { allDay: true, startsOn: "2026-11-21", endsOn: "2026-11-22" });

    const [change] = household().lastPush().changes;
    expect(change?.change.case).toBe("eventSetTime");
    expect(change?.change.value).toMatchObject({
      itemId: dinnerId,
      startsOn: "2026-11-21",
      endsOn: "2026-11-22",
    });
    expect(change?.change.value).not.toHaveProperty("startsAt");
    expect(change?.change.value).not.toHaveProperty("endsAt");
    expect(sync.getState().items.get(dinnerId)).toMatchObject({
      startsOn: "2026-11-21",
      endsOn: "2026-11-22",
      startsAt: undefined,
    });
  });

  it("moves and deletes an event at once", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal), spaceRow(3, work), dinner], 4);

    sync.moveEvent(dinnerId, work.id);
    const moved = sync.getState().items.get(dinnerId)?.spaceId;
    sync.deleteEvent(dinnerId);

    expect(household().pushes().flatMap(changesIn)).toEqual([
      { case: "itemMove", value: expect.objectContaining({ itemId: dinnerId, spaceId: work.id }) },
      { case: "itemDelete", value: expect.objectContaining({ itemId: dinnerId }) },
    ]);
    expect(moved).toBe(work.id);
    expect(sync.getState().items.has(dinnerId)).toBe(false);
  });

  describe("under a task", () => {
    const party = {
      id: "019a8f4e-5c00-7000-8000-0000000000c1",
      spaceId: personal.id,
      title: "Party",
    };
    const partyBody = itemPageId(party.id);
    const dinnersDay = dayPageId("2026-11-20");
    const underParty = {
      ...dinner,
      row: { ...dinner.row, value: { ...dinner.row.value, parentId: party.id } },
    };
    const onItsDay = stickerRow(8, {
      id: "019a8f4e-5c00-7000-8000-0000000000f1",
      pageId: dinnersDay,
      itemId: dinnerId,
      kind: StickerKind.EVENT,
    });
    const nested = () => [
      spaceRow(1, inbox),
      spaceRow(2, personal),
      spaceRow(3, work),
      underParty,
      itemRow(5, party),
      pageRow(7, { id: partyBody, kind: PageKind.ITEM, itemId: party.id }),
      onItsDay,
      stickerRow(10, {
        id: "019a8f4e-5c00-7000-8000-0000000000f3",
        pageId: partyBody,
        itemId: dinnerId,
        kind: StickerKind.EVENT,
      }),
    ];

    function stuckOn(pageId: string) {
      return stickersOn(pageId, sync.getState().stickers.values()).map(({ itemId, kind }) => ({
        itemId,
        kind,
      }));
    }

    it("puts an event under a task at once, which holds it in its document, keeping it on its day", () => {
      startUpToDate(
        [spaceRow(1, inbox), spaceRow(2, personal), dinner, itemRow(5, party), onItsDay],
        8,
      );

      sync.putUnder(dinnerId, party.id);

      expect(changesIn(household().lastPush())).toEqual([
        {
          case: "itemSetParent",
          value: expect.objectContaining({ itemId: dinnerId, parentId: party.id }),
        },
      ]);
      expect(sync.getState().items.get(dinnerId)?.parentId).toBe(party.id);
      expect(stuckOn(partyBody)).toEqual([]);
      expect(stuckOn(dinnersDay)).toEqual([{ itemId: dinnerId, kind: StickerKind.EVENT }]);
    });

    it("takes an event out at once, back at the end of its space's list", () => {
      startUpToDate(nested(), 10);

      sync.putUnder(dinnerId, null);

      expect(changesIn(household().lastPush()).map((change) => change.case)).toEqual([
        "itemSetParent",
        "stickerRemove",
      ]);
      expect(sync.getState().items.get(dinnerId)?.parentId).toBe("");
      expect(stuckOn(partyBody)).toEqual([]);
      expect(listOf(personal.id)).toEqual([party.id, dinnerId]);
      expect(stuckOn(dinnersDay)).toEqual([{ itemId: dinnerId, kind: StickerKind.EVENT }]);
    });

    it("takes an event out of its task before moving it to the end of another space's list", () => {
      startUpToDate(nested(), 10);

      sync.moveEvent(dinnerId, work.id);

      expect(changesIn(household().lastPush())).toEqual([
        {
          case: "itemSetParent",
          value: expect.objectContaining({ itemId: dinnerId, parentId: "" }),
        },
        {
          case: "itemMove",
          value: expect.objectContaining({ itemId: dinnerId, spaceId: work.id }),
        },
        { case: "stickerRemove", value: expect.anything() },
      ]);
      expect(sync.getState().items.get(dinnerId)).toMatchObject({ spaceId: work.id, parentId: "" });
      expect(listOf(work.id)).toEqual([dinnerId]);
      expect(stuckOn(partyBody)).toEqual([]);
      expect(stuckOn(dinnersDay)).toEqual([{ itemId: dinnerId, kind: StickerKind.EVENT }]);
    });
  });

  it("undoes an event the household refuses, and says why", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal)], 2);

    const itemId = sync.addEvent(inbox.id, {
      title: "Dinner",
      description: "",
      time: { allDay: true, startsOn: "2026-11-20", endsOn: "2026-11-20" },
    });
    const push = household().lastPush();
    household().commit(push, {
      [push.changes[0]?.changeId ?? ""]: "An event can only go in a space with a Google calendar.",
    });

    expect(sync.getState().items.has(itemId)).toBe(false);
    expect(sync.getState().problems).toEqual([
      "Couldn't save adding “Dinner”: An event can only go in a space with a Google calendar.",
    ]);
  });
});

describe("calendar stickers", () => {
  const today = "2026-11-17";
  const date = "2026-11-20";
  const dayPage = dayPageId(date);
  const task = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: inbox.id, title: "Buy milk" };
  const personal = {
    id: "019a8f4e-5c00-7000-8000-0000000000a3",
    kind: SpaceKind.PERSONAL,
    ownerId: me,
    name: "Personal",
    calendarMemberId: me,
    calendarState: CalendarState.SYNCING,
  };
  const timeline = dayTimeline(a4Portrait);
  const heightAt = (minutes: number) => Math.round(heightOfTime(timeline, minutes) * 100) / 100;
  const at = (day: string, hours: number, minutes = 0) =>
    new Date(
      Number(day.slice(0, 4)),
      Number(day.slice(5, 7)) - 1,
      Number(day.slice(8)),
      hours,
      minutes,
    ).getTime();

  beforeEach(() => {
    sync = new HouseholdSync({ memberId: me, connect, today: () => today });
  });

  function onCalendar(itemId: string) {
    return [...sync.getState().stickers.values()]
      .filter((sticker) => sticker.itemId === itemId && sticker.occurrence !== "")
      .map(({ id, pageId, occurrence, x, y }) => ({ id, pageId, occurrence, x, y }))
      .sort((a, b) => a.pageId.localeCompare(b.pageId));
  }

  function days(itemId: string) {
    return onCalendar(itemId).map(({ pageId, occurrence }) => `${pageId} ${occurrence}`);
  }

  function onDays(...dates: string[]) {
    return dates.map((each) => `${dayPageId(each)} ${each}`).sort();
  }

  function onDayPage(itemId: string, page = dayPage) {
    return onCalendar(itemId).find(({ pageId }) => pageId === page);
  }

  function pushed() {
    return household()
      .lastPush()
      .changes.map(({ change }) => change.case);
  }

  function addDinner(from: number, to: number, title = "Dinner") {
    return sync.addEvent(personal.id, {
      title,
      description: "",
      time: { allDay: false, startsAt: at(date, 0, from), endsAt: at(date, 0, to) },
    });
  }

  it("puts a dated task on its day's page at its time at once, in the same push", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...task, time: "09:00" })], 2);

    sync.setDate(task.id, date);

    expect(days(task.id)).toEqual(onDays(date));
    expect(onDayPage(task.id)).toMatchObject({ x: 20, y: heightAt(9 * 60) });
    expect(pushed()).toEqual(["itemSetDate", "pageCreate", "stickerPlace"]);
  });

  it("keeps a task without a time off the calendar, and puts it on when it gets one", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, task)], 2);

    sync.setDate(task.id, date);
    const dated = days(task.id);
    sync.setTime(task.id, "19:30");
    const timed = onDayPage(task.id);
    sync.setTime(task.id, "");

    expect(dated).toEqual([]);
    expect(timed).toMatchObject({ x: 20, y: heightAt(19 * 60 + 30) });
    expect(pushed()).toEqual(["itemSetTime", "stickerRemove"]);
    expect(days(task.id)).toEqual([]);
  });

  it("moves a task's sticker to its new date, at its time, and takes it off when the date is cleared", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...task, time: "07:15" })], 2);
    sync.setDate(task.id, date);

    sync.setDate(task.id, "2026-11-21");
    const moved = onDayPage(task.id, dayPageId("2026-11-21"));
    sync.setDate(task.id, "");

    expect(moved).toMatchObject({ y: heightAt(7 * 60 + 15) });
    expect(sync.getState().items.get(task.id)).toMatchObject({ date: "", time: "" });
    expect(days(task.id)).toEqual([]);
  });

  it("puts a task with a time on the calendar when making it repeat gives it its first date", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...task, time: "09:00" })], 2);

    sync.setRepeat(task.id, { frequency: "weekly", interval: 1, days: ["FR"] }, "schedule");

    expect(days(task.id)).toEqual(onDays(date));
  });

  it("adds a task at the day and time tapped, in the same push", () => {
    startUpToDate([spaceRow(1, inbox)], 1);

    const itemId = sync.addTask(inbox.id, "Call the plumber", { date, time: 14 * 60 });

    expect(sync.getState().items.get(itemId)).toMatchObject({ date, time: "14:00" });
    expect(onDayPage(itemId)).toMatchObject({ x: 20, y: heightAt(14 * 60) });
    expect(pushed().slice(0, 2)).toEqual(["itemCreate", "itemSetTime"]);
  });

  it("adds several tasks at the same day and time, each with a sticker of its own on its day's page", () => {
    startUpToDate([spaceRow(1, inbox)], 1);

    const [eggs = "", bread = ""] = sync.addTasks(inbox.id, ["Eggs", "Bread"], {
      date,
      time: 14 * 60,
    });

    expect(sync.getState().items.get(bread)).toMatchObject({ date, time: "14:00" });
    const placed = [onDayPage(eggs), onDayPage(bread)];
    expect(placed).toEqual([expect.anything(), expect.anything()]);
    expect(placed[0]).not.toEqual(placed[1]);
    expect(pushed().filter((change) => change === "pageCreate")).toHaveLength(1);
  });

  it("gives an undated task the day and time tapped", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, task)], 2);

    sync.setDate(task.id, date, 8 * 60);

    expect(sync.getState().items.get(task.id)).toMatchObject({ date, time: "08:00" });
    expect(onDayPage(task.id)).toMatchObject({ y: heightAt(8 * 60) });
    expect(pushed().slice(0, 2)).toEqual(["itemSetDate", "itemSetTime"]);
  });

  it("puts an event on its first day's page at the time it starts here, and in the heads of the days it lasts into", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal)], 2);

    const itemId = sync.addEvent(personal.id, {
      title: "Gran staying",
      description: "",
      time: { allDay: false, startsAt: at(date, 19), endsAt: at("2026-11-22", 10) },
    });

    expect(days(itemId)).toEqual(onDays(date, "2026-11-21", "2026-11-22"));
    expect(onDayPage(itemId)).toMatchObject({ x: 20, y: heightAt(19 * 60) });
    expect(onDayPage(itemId, dayPageId("2026-11-21"))).toMatchObject({ x: 20, y: 58 });
  });

  it("moves an event's stickers to the days it now happens on", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal)], 2);
    const itemId = addDinner(19 * 60, 20 * 60);

    sync.setEventTime(itemId, { allDay: true, startsOn: "2026-12-01", endsOn: "2026-12-02" });

    expect(days(itemId)).toEqual(onDays("2026-12-01", "2026-12-02"));
    expect(household().lastPush().changes[0]?.change.case).toBe("eventSetTime");
  });

  it("steps an event right of one it overlaps that starts first, moving a later one out of its way", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal)], 2);
    const film = addDinner(19 * 60 + 30, 21 * 60, "Film");

    const dinner = addDinner(19 * 60, 20 * 60);

    expect(onDayPage(dinner)).toMatchObject({ x: 20, y: heightAt(19 * 60) });
    expect(onDayPage(film)).toMatchObject({ x: 36, y: heightAt(19 * 60 + 30) });
    expect(pushed()).toContain("stickerMove");
  });

  it("lays out around the stickers of items it can't see, without moving them", () => {
    const hidden = {
      id: "019a8f4e-5c00-7000-8000-0000000001f1",
      pageId: dayPage,
      itemId: "019a8f4e-5c00-7000-8000-0000000000f1",
      kind: StickerKind.EVENT,
      occurrence: date,
      x: 20,
      y: heightAt(19 * 60 + 30),
      height: 90.4,
    };
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, personal),
        pageRow(3, { id: dayPage }),
        stickerRow(4, hidden),
      ],
      4,
    );

    const dinner = addDinner(19 * 60, 20 * 60);

    expect(onDayPage(dinner)).toMatchObject({ x: 20 });
    expect(sync.getState().stickers.get(hidden.id)).toMatchObject({ x: 20, y: hidden.y });
    expect(pushed()).not.toContain("stickerMove");
  });

  it("leaves a repeating task's sticker on the day ticked, and puts it on its next date", () => {
    const bins = { ...task, date: today, time: "07:00", repeat: "FREQ=WEEKLY;BYDAY=TU" };
    startUpToDate(
      [spaceRow(1, inbox), itemRow(2, { ...bins, repeatFrom: RepeatFrom.SCHEDULE })],
      2,
    );
    sync.setDate(task.id, today);

    sync.tickTask(task.id);

    expect(days(task.id)).toEqual(onDays(today, "2026-11-24"));

    sync.untickTask(task.id, today);

    expect(days(task.id)).toEqual(onDays(today));
  });

  it("leaves a repeating task as it was when its done sticker is dropped on its day", () => {
    const bins = { ...task, date: today, time: "10:00", repeat: "FREQ=WEEKLY;BYDAY=TU" };
    startUpToDate(
      [spaceRow(1, inbox), itemRow(2, { ...bins, repeatFrom: RepeatFrom.SCHEDULE })],
      2,
    );
    sync.setDate(task.id, today);
    sync.tickTask(task.id);
    const done = onDayPage(task.id, dayPageId(today))?.id ?? "";
    const stickers = onCalendar(task.id);
    const before = household().pushes().length;

    for (const time of [9 * 60, 11 * 60, null]) {
      sync.moveOnDayPage(done, time);

      expect(sync.getState().items.get(task.id)).toMatchObject({
        date: "2026-11-24",
        time: "10:00",
      });
      expect(onCalendar(task.id)).toEqual(stickers);
    }
    expect(household().pushes()).toHaveLength(before);
  });

  it("leaves a repeating task as it was when its done sticker is moved to another day", () => {
    const bins = { ...task, date: today, time: "10:00", repeat: "FREQ=WEEKLY;BYDAY=TU" };
    startUpToDate(
      [spaceRow(1, inbox), itemRow(2, { ...bins, repeatFrom: RepeatFrom.SCHEDULE })],
      2,
    );
    sync.setDate(task.id, today);
    sync.tickTask(task.id);
    const stickers = onCalendar(task.id);
    const before = household().pushes().length;

    sync.moveToDay(onDayPage(task.id, dayPageId(today))?.id ?? "", "2026-11-19", 9 * 60);

    expect(sync.getState().items.get(task.id)).toMatchObject({ date: "2026-11-24", time: "10:00" });
    expect(onCalendar(task.id)).toEqual(stickers);
    expect(household().pushes()).toHaveLength(before);
  });

  it("changes a task's time when its sticker is dropped on the timeline, and takes it off in the head", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...task, date, time: "07:00" })], 2);
    sync.setDate(task.id, date);
    const sticker = onDayPage(task.id);

    sync.moveOnDayPage(sticker?.id ?? "", 9 * 60);

    expect(sync.getState().items.get(task.id)?.time).toBe("09:00");
    expect(onDayPage(task.id)).toMatchObject({ id: sticker?.id, x: 20, y: heightAt(9 * 60) });
    expect(pushed()).toEqual(["itemSetTime", "stickerMove"]);

    const before = household().pushes().length;
    sync.moveOnDayPage(sticker?.id ?? "", 9 * 60);

    expect(household().pushes()).toHaveLength(before);

    sync.moveOnDayPage(sticker?.id ?? "", null);

    expect(sync.getState().items.get(task.id)?.time).toBe("");
    expect(days(task.id)).toEqual([]);
  });

  it("moves an event dropped on the timeline to start then, keeping its length", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal)], 2);
    const itemId = addDinner(19 * 60, 21 * 60);

    sync.moveOnDayPage(onDayPage(itemId)?.id ?? "", 18 * 60);

    const [change] = household().lastPush().changes;
    expect(change?.change.case).toBe("eventSetTime");
    expect(change?.change.value).toMatchObject({
      startsAt: timestampFromMs(at(date, 18)),
      endsAt: timestampFromMs(at(date, 20)),
    });
    expect(onDayPage(itemId)).toMatchObject({ x: 20, y: heightAt(18 * 60) });
  });

  it("makes an event dropped in the head all day, and one put on the timeline last an hour", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal)], 2);
    const itemId = addDinner(19 * 60, 21 * 60);
    const stickerId = onDayPage(itemId)?.id ?? "";

    sync.moveOnDayPage(stickerId, null);

    expect(sync.getState().items.get(itemId)).toMatchObject({ startsOn: date, endsOn: date });
    expect(onDayPage(itemId)).toMatchObject({ y: 58 });

    sync.moveOnDayPage(stickerId, 10 * 60);

    expect(household().lastPush().changes[0]?.change.value).toMatchObject({
      startsAt: timestampFromMs(at(date, 10)),
      endsAt: timestampFromMs(at(date, 11)),
    });
  });

  it("moves a task dropped on another day to that day and time, in one push", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...task, date, time: "07:00" })], 2);
    sync.setDate(task.id, date);
    const sticker = onDayPage(task.id);
    const before = household().pushes().length;

    sync.moveToDay(sticker?.id ?? "", "2026-11-21", 10 * 60);

    expect(household().pushes()).toHaveLength(before + 1);
    expect(sync.getState().items.get(task.id)).toMatchObject({
      date: "2026-11-21",
      time: "10:00",
    });
    expect(days(task.id)).toEqual(onDays("2026-11-21"));
    expect(onDayPage(task.id, dayPageId("2026-11-21"))).toMatchObject({ y: heightAt(10 * 60) });
    expect(pushed()).toEqual([
      "itemSetDate",
      "itemSetTime",
      "pageCreate",
      "stickerPlace",
      "stickerRemove",
    ]);
  });

  it("keeps a task's time when it's dropped on another day at the same time", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...task, date, time: "07:00" })], 2);
    sync.setDate(task.id, date);

    sync.moveToDay(onDayPage(task.id)?.id ?? "", "2026-11-18", 7 * 60);

    expect(sync.getState().items.get(task.id)).toMatchObject({ date: "2026-11-18", time: "07:00" });
    expect(pushed()).not.toContain("itemSetTime");
  });

  it("takes a task's time and sticker off when it's dropped in another day's head", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...task, date, time: "07:00" })], 2);
    sync.setDate(task.id, date);

    sync.moveToDay(onDayPage(task.id)?.id ?? "", "2026-11-21", null);

    expect(sync.getState().items.get(task.id)).toMatchObject({ date: "2026-11-21", time: "" });
    expect(days(task.id)).toEqual([]);
  });

  it("does nothing for a sticker dropped on its own day", () => {
    startUpToDate([spaceRow(1, inbox), itemRow(2, { ...task, date, time: "07:00" })], 2);
    sync.setDate(task.id, date);
    const before = household().pushes().length;

    sync.moveToDay(onDayPage(task.id)?.id ?? "", date, 9 * 60);

    expect(household().pushes()).toHaveLength(before);
  });

  it("starts an event dropped on another day's timeline then, keeping its length", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal)], 2);
    const itemId = addDinner(19 * 60, 21 * 60);

    sync.moveToDay(onDayPage(itemId)?.id ?? "", "2026-11-19", 18 * 60);

    expect(household().lastPush().changes[0]?.change.value).toMatchObject({
      startsAt: timestampFromMs(at("2026-11-19", 18)),
      endsAt: timestampFromMs(at("2026-11-19", 20)),
    });
    expect(days(itemId)).toEqual(onDays("2026-11-19"));
  });

  it("moves an event dropped in another day's head all day, keeping how many days it lasts", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal)], 2);
    const itemId = sync.addEvent(personal.id, {
      title: "Gran staying",
      description: "",
      time: { allDay: true, startsOn: date, endsOn: "2026-11-21" },
    });
    const second = onDayPage(itemId, dayPageId("2026-11-21"));

    sync.moveToDay(second?.id ?? "", "2026-11-24", null);

    expect(sync.getState().items.get(itemId)).toMatchObject({
      startsOn: "2026-11-23",
      endsOn: "2026-11-24",
    });
    expect(days(itemId)).toEqual(onDays("2026-11-23", "2026-11-24"));
  });

  it("makes a timed event dropped in another day's head all day there", () => {
    startUpToDate([spaceRow(1, inbox), spaceRow(2, personal)], 2);
    const itemId = addDinner(19 * 60, 21 * 60);

    sync.moveToDay(onDayPage(itemId)?.id ?? "", "2026-11-22", null);

    expect(sync.getState().items.get(itemId)).toMatchObject({
      startsOn: "2026-11-22",
      endsOn: "2026-11-22",
    });
  });
});

describe("text on pages", () => {
  const day = dayPageId("2026-11-21");
  const group = {
    id: "019a8f4e-5c00-7000-8000-0000000000e1",
    pageId: day,
    x: 48,
    y: 60,
    width: 300,
  };
  const first = { id: "019a8f4e-5c00-7000-8000-0000000000f1", groupId: group.id, order: "V" };
  const second = { id: "019a8f4e-5c00-7000-8000-0000000000f2", groupId: group.id, order: "k" };

  function groupRow(seq: number, value: typeof group): RowInit {
    return { seq: BigInt(seq), row: { case: "textGroup", value } };
  }

  function blockRow(seq: number, value: typeof first, markdown = "Buy milk"): RowInit {
    return { seq: BigInt(seq), row: { case: "textBlock", value: { ...value, markdown } } };
  }

  function startWithText() {
    startUpToDate(
      [
        spaceRow(1, inbox),
        pageRow(2, { id: day }),
        groupRow(3, group),
        blockRow(4, first, "# Shopping"),
        blockRow(5, second, "- Oat milk"),
      ],
      5,
    );
  }

  function changesIn(push: Push) {
    return push.changes.map(({ change }) => ({ case: change.case, value: change.value }));
  }

  function textOf(groupId: string) {
    const { textBlocks } = sync.getState();
    return blocksIn(groupId, textBlocks).map(({ markdown }) => markdown);
  }

  it("keeps the text the household sends, and drops a deleted group", () => {
    startWithText();

    expect(sync.getState().textGroups.get(group.id)).toMatchObject({ x: 48, width: 300 });
    expect(textOf(group.id)).toEqual(["# Shopping", "- Oat milk"]);

    household().update(
      { seq: 6n, row: { case: "deleted", value: { kind: RowKind.TEXT_GROUP, id: group.id } } },
      { seq: 6n, row: { case: "deleted", value: { kind: RowKind.TEXT_BLOCK, id: first.id } } },
      { seq: 6n, row: { case: "deleted", value: { kind: RowKind.TEXT_BLOCK, id: second.id } } },
    );

    expect(sync.getState().textGroups.size).toBe(0);
    expect(sync.getState().textBlocks.size).toBe(0);
  });

  it("adds text on a page nobody has written on, with the page, the group and its block in one push", () => {
    startUpToDate([spaceRow(1, inbox)], 1);

    const { groupId, blockId } = sync.addText(day, { x: 40, y: 80 }, 280, "# Monday");

    expect(changesIn(household().lastPush())).toEqual([
      {
        case: "pageCreate",
        value: expect.objectContaining({ pageId: day, kind: PageKind.DAY, ...a4Portrait }),
      },
      {
        case: "textGroupCreate",
        value: expect.objectContaining({ groupId, pageId: day, x: 40, y: 80, width: 280 }),
      },
      {
        case: "textBlockCreate",
        value: expect.objectContaining({ blockId, groupId, markdown: "# Monday" }),
      },
    ]);
    expect(sync.getState().textGroups.get(groupId)).toMatchObject({ placedBy: me, createdBy: me });
    expect(textOf(groupId)).toEqual(["# Monday"]);
  });

  it("adds text with the ids it's given, as text drafted before it's put on the page has", () => {
    startUpToDate([spaceRow(1, inbox)], 1);
    const given = { groupId: newId(), blockId: newId() };

    expect(sync.addText(day, { x: 40, y: 80 }, 280, "", given)).toEqual(given);

    expect(changesIn(household().lastPush()).slice(1)).toEqual([
      {
        case: "textGroupCreate",
        value: expect.objectContaining({ groupId: given.groupId, pageId: day }),
      },
      {
        case: "textBlockCreate",
        value: expect.objectContaining({ ...given, markdown: "" }),
      },
    ]);
    expect(textOf(given.groupId)).toEqual([""]);
  });

  it("adds text on a task's body page, creating the page", () => {
    const task = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: inbox.id, title: "Trip" };
    startUpToDate([spaceRow(1, inbox), itemRow(2, task)], 2);

    sync.addText(itemPageId(task.id), { x: 40, y: 40 }, 300, "Pack");

    expect(changesIn(household().lastPush())[0]).toEqual({
      case: "pageCreate",
      value: expect.objectContaining({
        pageId: itemPageId(task.id),
        kind: PageKind.ITEM,
        itemId: task.id,
      }),
    });
  });

  it("adds blocks between others, at the start and at the end of a group", () => {
    startWithText();

    sync.addBlock(group.id, first.id, "Between");
    sync.addBlock(group.id, null, "Start");
    sync.addBlock(group.id, second.id, "End");

    expect(textOf(group.id)).toEqual(["Start", "# Shopping", "Between", "- Oat milk", "End"]);
  });

  it("edits, moves, resizes and deletes text at once, and undoes a refused change", () => {
    startWithText();

    sync.editBlock(first.id, "# Groceries");
    sync.moveTextGroup(group.id, 100, 200);
    sync.resizeTextGroup(group.id, 240);

    expect(textOf(group.id)).toEqual(["# Groceries", "- Oat milk"]);
    expect(sync.getState().textGroups.get(group.id)).toMatchObject({ x: 100, y: 200, width: 240 });
    const edit = household().pushes()[0];
    if (!edit) throw new Error("Nothing was pushed");
    household().commit(edit, { [edit.changes[0]?.changeId ?? ""]: "Too long." });

    expect(textOf(group.id)).toEqual(["# Shopping", "- Oat milk"]);
    expect(sync.getState().problems).toEqual(["Couldn't save changing text: Too long."]);

    sync.deleteBlock(second.id);

    expect(textOf(group.id)).toEqual(["# Shopping"]);
  });

  it("deletes the group when its last block is deleted", () => {
    startWithText();

    sync.deleteBlock(second.id);
    sync.deleteBlock(first.id);

    expect(changesIn(household().lastPush())).toEqual([
      { case: "textGroupDelete", value: expect.objectContaining({ groupId: group.id }) },
    ]);
    expect(sync.getState().textGroups.size).toBe(0);
    expect(sync.getState().textBlocks.size).toBe(0);
  });

  it("writes a group's lines in one push: made, edited, moved and deleted", () => {
    startWithText();
    const made = "019a8f4e-5c00-7000-8000-0000000000f9";

    sync.writeLines(group.id, [
      { id: second.id, kind: "bulleted", depth: 1, text: "Oat milk" },
      { id: made, kind: "paragraph", depth: 0, text: "**Soon**" },
    ]);

    expect(textOf(group.id)).toEqual(["  - Oat milk", "**Soon**"]);
    expect(
      changesIn(household().lastPush())
        .map(({ case: kind }) => kind)
        .sort(),
    ).toEqual(["textBlockCreate", "textBlockDelete", "textBlockEdit"]);
    expect(household().pushes()).toHaveLength(1);

    sync.writeLines(group.id, [
      { id: made, kind: "paragraph", depth: 0, text: "**Soon**" },
      { id: second.id, kind: "bulleted", depth: 1, text: "Oat milk" },
    ]);

    expect(textOf(group.id)).toEqual(["**Soon**", "  - Oat milk"]);
    expect(changesIn(household().lastPush()).map(({ case: kind }) => kind)).toEqual([
      "textBlockMove",
    ]);
  });

  it("deletes the group when no lines are left to write", () => {
    startWithText();

    sync.writeLines(group.id, []);

    expect(changesIn(household().lastPush())).toEqual([
      { case: "textGroupDelete", value: expect.objectContaining({ groupId: group.id }) },
    ]);
    expect(sync.getState().textGroups.size).toBe(0);
    expect(sync.getState().textBlocks.size).toBe(0);
  });

  it("pushes nothing when the lines are as they're stored", () => {
    startWithText();

    sync.writeLines(group.id, [
      { id: first.id, kind: "heading1", depth: 0, text: "Shopping" },
      { id: second.id, kind: "bulleted", depth: 0, text: "Oat milk" },
    ]);

    expect(household().pushes()).toEqual([]);
  });

  it("puts lines on a page as a new group, with the page, in one push", () => {
    startUpToDate([spaceRow(1, inbox)], 1);
    const groupId = newId();
    const lines = [
      { id: newId(), kind: "heading2" as const, depth: 0, text: "Monday" },
      { id: newId(), kind: "numbered" as const, depth: 0, text: "Swim" },
    ];

    sync.addLines(day, { x: 40, y: 80 }, 280, groupId, lines);

    expect(changesIn(household().lastPush()).map(({ case: kind }) => kind)).toEqual([
      "pageCreate",
      "textGroupCreate",
      "textBlockCreate",
      "textBlockCreate",
    ]);
    expect(textOf(groupId)).toEqual(["## Monday", "1. Swim"]);
  });

  it("splits a group before a block into a new group, as wide, and joins it back", () => {
    startWithText();

    const split = sync.splitTextGroup(second.id, { x: 48, y: 400 });

    if (!split) throw new Error("Nothing was split");
    expect(sync.getState().textGroups.get(split)).toMatchObject({
      pageId: day,
      y: 400,
      width: 300,
    });
    expect(textOf(group.id)).toEqual(["# Shopping"]);
    expect(textOf(split)).toEqual(["- Oat milk"]);

    sync.joinTextGroups(group.id, split);

    expect(textOf(group.id)).toEqual(["# Shopping", "- Oat milk"]);
    expect(sync.getState().textGroups.has(split)).toBe(false);
    expect(changesIn(household().lastPush()).map(({ case: kind }) => kind)).toEqual([
      "textBlockMove",
      "textGroupDelete",
    ]);
  });

  it("takes lines out of a group to a group of their own, as they're lifted, in one push", () => {
    startWithText();

    const into = sync.liftOutLines(
      group.id,
      [{ id: second.id, kind: "paragraph", depth: 0, text: "Oat milk" }],
      { x: 84, y: 420 },
    );

    if (!into) throw new Error("Nothing was taken out");
    expect(into).not.toBe(group.id);
    expect(sync.getState().textGroups.get(into)).toMatchObject({
      pageId: day,
      x: 84,
      y: 420,
      width: 300,
    });
    expect(textOf(group.id)).toEqual(["# Shopping"]);
    expect(textOf(into)).toEqual(["Oat milk"]);
    expect(changesIn(household().lastPush()).map(({ case: kind }) => kind)).toEqual([
      "textGroupCreate",
      "textBlockMove",
      "textBlockEdit",
    ]);
    expect(household().pushes()).toHaveLength(1);
  });

  it("moves the group itself when the lines taken out are all of it", () => {
    startWithText();

    const into = sync.liftOutLines(
      group.id,
      [
        { id: first.id, kind: "heading1", depth: 0, text: "Shopping" },
        { id: second.id, kind: "bulleted", depth: 0, text: "Oat milk" },
      ],
      { x: 84, y: 420 },
    );

    expect(into).toBe(group.id);
    expect(sync.getState().textGroups.get(group.id)).toMatchObject({ x: 84, y: 420 });
    expect(changesIn(household().lastPush()).map(({ case: kind }) => kind)).toEqual([
      "textGroupMove",
    ]);
  });

  it("takes out nothing that isn't the group's", () => {
    startWithText();

    const elsewhere = { id: newId(), kind: "paragraph" as const, depth: 0, text: "Eggs" };
    expect(sync.liftOutLines(group.id, [elsewhere], { x: 0, y: 0 })).toBe(null);
    expect(sync.liftOutLines(group.id, [], { x: 0, y: 0 })).toBe(null);
    expect(household().pushes()).toEqual([]);
  });

  it("splits nothing before a group's first block", () => {
    startWithText();

    expect(sync.splitTextGroup(first.id, { x: 0, y: 0 })).toBe(null);
    expect(household().pushes()).toEqual([]);
  });

  it("deletes the text on a task's body page with the task", () => {
    const task = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: inbox.id, title: "Trip" };
    const body = itemPageId(task.id);
    startUpToDate(
      [
        spaceRow(1, inbox),
        itemRow(2, task),
        pageRow(3, { id: body, kind: PageKind.ITEM, itemId: task.id }),
        groupRow(4, { ...group, pageId: body }),
        blockRow(5, first),
      ],
      5,
    );

    sync.deleteTask(task.id);

    expect(sync.getState().textGroups.size).toBe(0);
    expect(sync.getState().textBlocks.size).toBe(0);
  });
});

describe("ink on pages", () => {
  const day = dayPageId("2026-11-23");
  const nextDay = dayPageId("2026-11-24");
  const first = "019a8f4e-5c00-7000-8000-0000000000b1";
  const second = "019a8f4e-5c00-7000-8000-0000000000b2";
  const samples = { x: [40, 41.5], y: [60, 62.25], time: [0, 4] };

  function strokeRow(seq: number, id: string, pageId = day): RowInit {
    const value = {
      id,
      pageId,
      drawnBy: housemate,
      input: Input.PENCIL,
      tool: Tool.PEN,
      colour: 0x1a1a1a,
      size: 1.4,
      samples: encodeSamples(samples),
    };
    return { seq: BigInt(seq), row: { case: "stroke", value } };
  }

  function erasedRow(seq: number, id: string): RowInit {
    return { seq: BigInt(seq), row: { case: "deleted", value: { kind: RowKind.STROKE, id } } };
  }

  function strokeIds() {
    return [...sync.getState().strokes.keys()].sort();
  }

  it("pulls a page's ink when it shows it, until it has caught up", () => {
    startUpToDate();

    sync.followInk(day);
    household().inkReply(day, [strokeRow(3, first)], 3, false);
    household().inkReply(day, [strokeRow(4, second)], 4);

    expect(household().inkPulls()).toEqual([
      { pageId: day, cursor: 0 },
      { pageId: day, cursor: 3 },
    ]);
    expect(strokeIds()).toEqual([first, second]);
  });

  it("pulls a page's ink only once it's connected, after everything else", () => {
    sync.followInk(day);
    sync.start();

    household().welcome(2);

    expect(
      household().received.map(({ message }) => message.case === "pull" && message.value.pageId),
    ).toEqual(["", day]);
  });

  it("pulls the page it's on again from where it caught up on connecting again, counting what arrived since", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [strokeRow(3, first)], 3);
    household().update(strokeRow(5, second));
    sync.followInk(nextDay);
    household().inkReply(nextDay, [], 6);

    sync.followInk(day);
    household().closeWith(1006);
    vi.advanceTimersByTime(longestReconnectDelay);
    household().welcome(6);

    expect(connections[0]?.inkPulls()).toEqual([
      { pageId: day, cursor: 0 },
      { pageId: nextDay, cursor: 0 },
    ]);
    expect(household().inkPulls()).toEqual([{ pageId: day, cursor: 5 }]);
  });

  it("tells subscribers nothing as it shows pages with no ink, on a device that keeps none", () => {
    startUpToDate();
    const listener = vi.fn();
    sync.subscribe(listener);

    sync.followInk(day);
    sync.showInk(nextDay);
    household().inkReply(day, [], 3);
    household().inkReply(nextDay, [], 3);

    expect(household().inkPulls()).toEqual([
      { pageId: day, cursor: 0 },
      { pageId: nextDay, cursor: 0 },
    ]);
    expect(listener).not.toHaveBeenCalled();
  });

  it("tells subscribers when the ink of a page it shows arrives", () => {
    startUpToDate();
    sync.followInk(day);
    const listener = vi.fn();
    sync.subscribe(listener);

    household().inkReply(day, [strokeRow(3, first)], 3);

    expect(listener).toHaveBeenCalled();
    expect(strokeIds()).toEqual([first]);
  });

  it("doesn't pull a page's ink again while it's on it", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [strokeRow(3, first)], 3);

    sync.followInk(day);

    expect(household().inkPulls()).toEqual([{ pageId: day, cursor: 0 }]);
  });

  it("keeps a late reply for a page it no longer shows, without pulling it further", () => {
    startUpToDate();
    sync.followInk(day);
    sync.followInk(nextDay);

    household().inkReply(day, [strokeRow(3, first)], 3, false);

    expect(strokeIds()).toEqual([first]);
    expect(household().inkPulls()).toEqual([
      { pageId: day, cursor: 0 },
      { pageId: nextDay, cursor: 0 },
    ]);
  });

  it("pulls the ink of a page shown beside the one it's on, without pulling its own again", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [strokeRow(3, first)], 3);

    sync.showInk(nextDay);
    household().inkReply(nextDay, [strokeRow(4, second, nextDay)], 4, false);
    household().inkReply(nextDay, [], 5);

    expect(household().inkPulls()).toEqual([
      { pageId: day, cursor: 0 },
      { pageId: nextDay, cursor: 0 },
      { pageId: nextDay, cursor: 4 },
    ]);
    expect(strokeIds()).toEqual([first, second]);
  });

  it("moves on to the page beside it, and shows the one it leaves beside it, without pulling either again", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [], 3);
    sync.showInk(nextDay);
    household().inkReply(nextDay, [], 4);

    sync.followInk(nextDay);
    sync.showInk(day);

    expect(household().inkPulls()).toHaveLength(2);
  });

  it("keeps pulling a page it moves off while pulling it, when it's still shown beside", () => {
    startUpToDate();
    sync.showInk(nextDay);
    sync.followInk(day);
    household().inkReply(nextDay, [], 3);

    sync.showInk(day);
    sync.followInk(nextDay);
    household().inkReply(day, [], 4, false);
    household().inkReply(day, [], 5);

    expect(household().inkPulls()).toEqual([
      { pageId: nextDay, cursor: 0 },
      { pageId: day, cursor: 0 },
      { pageId: day, cursor: 4 },
    ]);
  });

  it("doesn't pull a page shown beside another while it's on it", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [], 3);

    sync.showInk(day);

    expect(household().inkPulls()).toEqual([{ pageId: day, cursor: 0 }]);
  });

  it("pulls the pages shown beside the one it's on again on connecting again, but not those no longer shown", () => {
    startUpToDate();
    sync.followInk(day);
    sync.showInk(nextDay);
    sync.showInk(dayPageId("2026-11-25"));
    sync.hideInk(dayPageId("2026-11-25"));

    household().closeWith(1006);
    vi.advanceTimersByTime(longestReconnectDelay);
    household().welcome(2);
    household().inkReply(day, [], 3);

    expect(
      household()
        .inkPulls()
        .map(({ pageId }) => pageId),
    ).toEqual([day, nextDay]);
  });

  it("keeps the strokes the household adds and erases on the page it's on", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [strokeRow(3, first)], 3);

    household().update(strokeRow(4, second), erasedRow(4, first));

    expect(strokeIds()).toEqual([second]);
  });

  it("keeps the strokes the household adds and erases on a page shown beside, as they're committed", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [], 3);
    sync.showInk(nextDay);
    household().inkReply(nextDay, [strokeRow(4, first, nextDay)], 4);

    household().update(strokeRow(5, second, nextDay));
    household().update(erasedRow(6, first));
    household().closeWith(1006);
    vi.advanceTimersByTime(longestReconnectDelay);
    household().welcome(6);
    household().inkReply(day, [], 6);

    expect(strokeIds()).toEqual([second]);
    expect(household().inkPulls()).toEqual([
      { pageId: day, cursor: 3 },
      { pageId: nextDay, cursor: 6 },
    ]);
  });

  it("drops the strokes the household sends for pages it doesn't show", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [], 3);

    household().update(strokeRow(4, first, nextDay));

    expect(strokeIds()).toEqual([]);
  });

  it("pulls a page it left again from where it caught up, once it dropped a stroke sent for it", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [strokeRow(3, first)], 3);
    sync.followInk(nextDay);
    household().inkReply(nextDay, [], 4);
    household().update(strokeRow(5, second, day));

    sync.followInk(day);

    expect(strokeIds()).toEqual([first]);
    expect(household().inkPulls().at(-1)).toEqual({ pageId: day, cursor: 3 });
  });

  it("takes away a stroke erased on a page it left, without pulling the page again", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [strokeRow(3, first)], 3);
    sync.followInk(nextDay);
    household().inkReply(nextDay, [], 4);

    household().update(erasedRow(5, first));
    sync.followInk(day);

    expect(strokeIds()).toEqual([]);
    expect(household().inkPulls()).toHaveLength(2);
  });

  it("keeps the strokes sent for a page it's still pulling, without catching up past the pull", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [strokeRow(3, first)], 3, false);

    household().update(strokeRow(7, second));
    household().closeWith(1006);
    vi.advanceTimersByTime(longestReconnectDelay);
    household().welcome(7);

    expect(strokeIds()).toEqual([first, second]);
    expect(household().inkPulls()).toEqual([{ pageId: day, cursor: 0 }]);
  });

  it("keeps showing a page shown in two places until neither shows it", () => {
    const reconnected = (seq: number) => {
      household().closeWith(1006);
      vi.advanceTimersByTime(longestReconnectDelay);
      household().welcome(seq);
      household().inkReply(day, [], seq);
      return household()
        .inkPulls()
        .map(({ pageId }) => pageId);
    };
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [], 2);
    sync.showInk(nextDay);
    sync.showInk(nextDay);
    household().inkReply(nextDay, [], 2);

    sync.hideInk(nextDay);
    household().update(strokeRow(3, first, nextDay));
    const whileShownOnce = reconnected(3);
    household().inkReply(nextDay, [], 3);
    sync.hideInk(nextDay);
    household().update(strokeRow(4, second, nextDay));
    const onceHidden = reconnected(4);

    expect(strokeIds()).toEqual([first]);
    expect(whileShownOnce).toEqual([day, nextDay]);
    expect(onceHidden).toEqual([day]);
  });

  describe("a page the household deletes, or the member no longer sees", () => {
    const added = "019a8f4e-5c00-7000-8000-0000000000c2";
    const withAdded = [spaceRow(1, inbox), pageRow(2, { id: added, kind: PageKind.ITEM })];

    it("forgets the page's strokes, keeping the others", () => {
      startUpToDate(withAdded);
      sync.followInk(added);
      household().inkReply(added, [strokeRow(3, first, added)], 3);
      sync.followInk(day);
      household().inkReply(day, [strokeRow(4, second)], 4);

      household().update(pageGoneRow(5, added));

      expect(strokeIds()).toEqual([second]);
    });

    it("pulls the page's ink from the start once it's sent again, as when it's back in sight", () => {
      startUpToDate(withAdded);
      sync.followInk(added);
      household().inkReply(added, [strokeRow(3, first, added)], 3);
      sync.followInk(day);
      household().inkReply(day, [], 3);
      household().update(pageGoneRow(4, added));

      household().update(pageRow(5, { id: added, kind: PageKind.ITEM }));
      sync.followInk(added);

      expect(household().inkPulls().at(-1)).toEqual({ pageId: added, cursor: 0 });
    });

    it("doesn't catch up with the page from a pull answered after it went", () => {
      startUpToDate(withAdded);
      sync.followInk(added);
      household().update(pageGoneRow(3, added));
      household().inkReply(added, [], 3);

      household().update(pageRow(4, { id: added, kind: PageKind.ITEM }));
      sync.followInk(day);
      sync.followInk(added);

      expect(household().inkPulls().at(-1)).toEqual({ pageId: added, cursor: 0 });
    });

    it("doesn't pull the page's ink when it was waiting to", () => {
      startUpToDate(withAdded);
      sync.followInk(day);
      sync.showInk(added);

      household().update(pageGoneRow(3, added));
      household().inkReply(day, [], 3);

      expect(household().inkPulls()).toEqual([{ pageId: day, cursor: 0 }]);
    });
  });

  it("adds a stroke at once, with its page when nobody has put anything on it yet", () => {
    startUpToDate();
    const drawnAt = Date.UTC(2026, 10, 23, 9, 30) + 0.375;

    const strokeId = sync.addStroke(day, {
      drawnAt,
      input: Input.PENCIL,
      tool: Tool.MONOLINE,
      colour: 0x2255aa,
      size: 1.5,
      samples,
    });

    const [page, added] = household()
      .lastPush()
      .changes.map(({ change }) => change);
    expect(page).toMatchObject({ case: "pageCreate", value: { pageId: day, kind: PageKind.DAY } });
    expect(added).toMatchObject({
      case: "strokeAdd",
      value: { strokeId, pageId: day, tool: Tool.MONOLINE, colour: 0x2255aa, size: 1.5 },
    });
    const stroke = sync.getState().strokes.get(strokeId);
    expect(stroke).toMatchObject({ pageId: day, drawnBy: me, input: Input.PENCIL });
    expect(stroke && decodeSamples(stroke.samples)).toEqual(samples);
    expect(stroke?.drawnAt && timestampMs(stroke.drawnAt)).toBe(Date.UTC(2026, 10, 23, 9, 30));
  });

  it("adds a stroke whose samples are already encoded, sending those very bytes", () => {
    startUpToDate();
    const encoded = encodeSamples(samples);

    const strokeId = sync.addStroke(day, {
      drawnAt: Date.UTC(2026, 10, 23, 9, 30),
      input: Input.PENCIL,
      tool: Tool.PEN,
      colour: 0x1a1a1a,
      size: 1.4,
      samples: encoded,
    });

    const added = household()
      .lastPush()
      .changes.map(({ change }) => change)
      .find(({ case: kind }) => kind === "strokeAdd");
    expect(added?.value).toMatchObject({ strokeId, samples: encoded });
    expect(sync.getState().strokes.get(strokeId)?.samples).toEqual(encoded);
  });

  it("erases strokes at once, and draws them again if the household refuses", () => {
    startUpToDate();
    sync.followInk(day);
    household().inkReply(day, [strokeRow(3, first), strokeRow(4, second)], 4);

    sync.eraseStrokes([first, second]);

    const push = household().lastPush();
    expect(push.changes.map(({ change }) => change)).toEqual([
      expect.objectContaining({
        case: "strokeErase",
        value: expect.objectContaining({ strokeIds: [first, second] }),
      }),
    ]);
    expect(strokeIds()).toEqual([]);

    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "There's no such stroke." });

    expect(strokeIds()).toEqual([first, second]);
    expect(sync.getState().problems).toEqual(["Couldn't save erasing: There's no such stroke."]);
  });

  it("erases more strokes than one erase holds in several, as one action", () => {
    startUpToDate();
    const ids = Array.from({ length: eraseLimit + 1 }, () => newId());

    sync.eraseStrokes(ids);

    const changes = household().lastPush().changes;
    expect(
      changes.map(({ change }) => change.case === "strokeErase" && change.value.strokeIds.length),
    ).toEqual([eraseLimit, 1]);
    expect(new Set(changes.map(({ actionId }) => actionId)).size).toBe(1);
  });
});

describe("keeping the household on the device", () => {
  class KeptInMemory implements HouseholdStore {
    rows = new Map<string, KeptRow>();
    cursors = new Map<string, bigint>();
    opened = new Map<string, number>();
    generation = "";
    load = async (): Promise<KeptHousehold> => ({
      rows: [...this.rows.values()].map(({ row }) => row),
      cursors: new Map(this.cursors),
      opened: new Map(this.opened),
      generation: this.generation,
    });
    keepRow = (row: KeptRow) => {
      this.rows.set(`${row.kind} ${row.id}`, row);
    };
    forgetRow = (kind: string, id: string) => {
      this.rows.delete(`${kind} ${id}`);
    };
    keepCursor = (pageId: string, cursor: bigint) => {
      this.cursors.set(pageId, cursor);
    };
    keepOpened = (pageId: string, at: number) => {
      this.opened.set(pageId, at);
    };
    forgetPages = (pageIds: readonly string[]) => {
      for (const [key, { pageId }] of this.rows) {
        if (pageId !== null && pageIds.includes(pageId)) this.rows.delete(key);
      }
      for (const pageId of pageIds) {
        this.cursors.delete(pageId);
        this.opened.delete(pageId);
      }
    };
    startOver = (generation: string) => {
      this.rows.clear();
      this.cursors.clear();
      this.generation = generation;
    };
  }

  const today = "2026-11-25";
  const day = dayPageId(today);
  const dayAfter = dayPageId("2026-11-26");
  const farAhead = dayPageId("2027-03-01");
  const first = "019a8f4e-5c00-7000-8000-0000000000b1";
  const second = "019a8f4e-5c00-7000-8000-0000000000b2";
  const samples = { x: [40, 41.5], y: [60, 62.25], time: [0, 4] };
  const drawn = { input: Input.PENCIL, tool: Tool.PEN, colour: 0x1a1a1a, size: 1.4, samples };

  let store: KeptInMemory;
  let date: string;

  function strokeRow(seq: number, id: string, pageId: string): RowInit {
    const value = { id, pageId, drawnBy: housemate, ...drawn, samples: encodeSamples(samples) };
    return { seq: BigInt(seq), row: { case: "stroke", value } };
  }

  function keep(...rows: RowInit[]) {
    for (const init of rows) {
      const row = create(RowSchema, init);
      if (row.row.case !== "space" && row.row.case !== "stroke") throw new Error("Not kept here");
      const pageId = row.row.case === "stroke" ? row.row.value.pageId : null;
      store.keepRow({ kind: row.row.case, id: row.row.value.id, pageId, row });
    }
  }

  function launch() {
    sync.stop();
    sync = new HouseholdSync({ memberId: me, connect, store, today: () => date });
  }

  async function started() {
    sync.start();
    await vi.advanceTimersByTimeAsync(0);
  }

  async function caughtUp(rows: RowInit[] = [spaceRow(1, inbox), spaceRow(2, home)], seq = 2) {
    await started();
    household().welcome(seq);
    household().reply(rows, seq);
  }

  function answerInkPulls(rowsOf: (pageId: string) => RowInit[] = () => [], cursor = 9) {
    const end = household();
    let answered = 0;
    while (end.inkPulls().length > answered) {
      const { pageId } = end.inkPulls()[answered] ?? { pageId: "" };
      answered += 1;
      end.inkReply(pageId, rowsOf(pageId), cursor);
    }
    return end.inkPulls().map(({ pageId }) => pageId);
  }

  function strokeIds() {
    return [...sync.getState().strokes.keys()].sort();
  }

  function keptNow() {
    return keptPages({ today: date, opened: store.opened });
  }

  beforeEach(() => {
    store = new KeptInMemory();
    date = today;
    launch();
  });

  it("keeps a Debt's statements, and forgets one once it's deleted", async () => {
    const statement = "019a8f4e-5c00-7000-8000-0000000000e1";
    const itemId = "019a8f4e-5c00-7000-8000-0000000000d2";
    const set = { id: statement, itemId, on: "2026-12-01", balance: 840000n, rate: 1990 };
    await caughtUp([spaceRow(1, inbox), debtStatementRow(2, set)], 2);

    expect(store.rows.get(`debtStatement ${statement}`)?.row.row).toMatchObject({
      case: "debtStatement",
      value: { itemId, balance: 840000n, rate: 1990 },
    });

    const deleted = { kind: RowKind.DEBT_STATEMENT, id: statement };
    household().update({ seq: 3n, row: { case: "deleted", value: deleted } });

    expect(store.rows.has(`debtStatement ${statement}`)).toBe(false);
  });

  it("keeps the Budget's drafts, their changes and earlier plans, and forgets a draft thrown away", async () => {
    const draft = "019a8f4e-5c00-7000-8000-0000000000f1";
    const change = "019a8f4e-5c00-7000-8000-0000000000f2";
    const version = "019a8f4e-5c00-7000-8000-0000000000f3";
    const made = { madeBy: me, madeAt: timestampFromMs(Date.UTC(2026, 11, 18)) };
    const fields = { case: "item" as const, value: { amount: 130000n } };
    await caughtUp(
      [
        spaceRow(1, inbox),
        { seq: 2n, row: { case: "budgetDraft", value: { id: draft, name: "Move", ...made } } },
        {
          seq: 3n,
          row: {
            case: "budgetDraftChange",
            value: { id: change, draftId: draft, targetId: newId(), fields },
          },
        },
        {
          seq: 4n,
          row: { case: "budgetVersion", value: { id: version, draftName: "Spring", ...made } },
        },
      ],
      4,
    );

    expect(store.rows.get(`budgetDraft ${draft}`)?.row.row).toMatchObject({
      value: { name: "Move" },
    });
    expect(store.rows.get(`budgetDraftChange ${change}`)?.row.row).toMatchObject({
      value: { draftId: draft, fields: { value: { amount: 130000n } } },
    });
    expect(store.rows.get(`budgetVersion ${version}`)?.row.row).toMatchObject({
      value: { draftName: "Spring" },
    });

    household().update(
      { seq: 5n, row: { case: "deleted", value: { kind: RowKind.BUDGET_DRAFT, id: draft } } },
      {
        seq: 6n,
        row: { case: "deleted", value: { kind: RowKind.BUDGET_DRAFT_CHANGE, id: change } },
      },
    );

    expect(store.rows.has(`budgetDraft ${draft}`)).toBe(false);
    expect(store.rows.has(`budgetDraftChange ${change}`)).toBe(false);
    expect(store.rows.has(`budgetVersion ${version}`)).toBe(true);
  });

  it("starts from what it kept before connecting, and catches up from where it was", async () => {
    keep(spaceRow(1, inbox), spaceRow(2, home));
    store.keepCursor("", 7n);

    sync.start();
    expect(connections).toHaveLength(0);
    expect(sync.getState().status).toBe("connecting");
    await vi.advanceTimersByTimeAsync(0);

    expect(names()).toEqual(["Inbox", "Home"]);
    household().welcome(9);
    expect(household().pulls()).toEqual([7]);
  });

  it("keeps what the household sends, and where it has caught up to, for the next launch", async () => {
    await caughtUp();
    expect(store.cursors.get("")).toBe(2n);

    household().update(spaceRow(5, { ...home, name: "Our home" }));
    household().update({
      seq: 6n,
      row: { case: "deleted", value: { kind: RowKind.SPACE, id: inbox.id } },
    });
    expect(store.cursors.get("")).toBe(6n);

    launch();
    await started();
    expect(names()).toEqual(["Our home"]);
    household().welcome(6);
    expect(household().pulls()).toEqual([6]);
  });

  it("keeps a space's list lines for the next launch, and forgets one once it's deleted", async () => {
    const seeds = "019a8f4e-5c00-7000-8000-0000000000c2";
    const leeks = "019a8f4e-5c00-7000-8000-0000000000c3";
    await caughtUp(
      [
        spaceRow(1, inbox),
        spaceRow(2, home),
        lineRow(3, { id: seeds, spaceId: home.id, markdown: "Seeds to buy" }),
        lineRow(4, { id: leeks, spaceId: home.id, markdown: "- Leeks", position: "W" }),
      ],
      4,
    );
    household().update(lineGoneRow(5, leeks));

    launch();
    await started();
    expect(linesOf(home.id)).toEqual(["Seeds to buy"]);
  });

  it("forgets what it kept once the household was restored, and keeps the generation", async () => {
    const restored = "019b0a00-0000-7000-8000-000000000001";
    keep(spaceRow(1, inbox), spaceRow(2, home), strokeRow(3, first, day));
    store.keepCursor("", 7n);
    store.keepCursor(day, 3n);
    store.keepOpened(day, 1);

    await started();
    household().welcome(9, me, restored);
    const keptOnWelcome = { rows: store.rows.size, cursors: store.cursors.size };
    household().reply([spaceRow(2, home)], 9);

    expect(household().pulls()).toEqual([0]);
    expect(keptOnWelcome).toEqual({ rows: 0, cursors: 0 });
    expect(store.generation).toBe(restored);
    expect([...store.rows.keys()]).toEqual([`space ${home.id}`]);
    expect(store.opened.get(day)).toBe(1);

    launch();
    await started();
    household().welcome(9, me, restored);
    expect(household().pulls()).toEqual([9]);
  });

  it("pulls the ink of each page it keeps in turn on connecting, the shown page first", async () => {
    sync.followInk(day);
    await caughtUp();

    const pulled = answerInkPulls();

    const kept = keptNow();
    expect(kept.has(dayAfter)).toBe(true);
    expect(pulled[0]).toBe(day);
    expect(pulled).toHaveLength(kept.size);
    expect(new Set(pulled)).toEqual(kept);
    expect(sync.getState().inkHeld).toEqual(kept);
  });

  it("pulls each kept page from where it caught up when it connects again", async () => {
    sync.followInk(day);
    await caughtUp();
    answerInkPulls(() => [], 9);
    household().closeWith(1006);
    vi.advanceTimersByTime(longestReconnectDelay);

    household().welcome(9);

    expect(household().inkPulls()[0]).toEqual({ pageId: day, cursor: 9 });
    const kept = keptNow();
    launch();
    await started();
    household().welcome(9);
    answerInkPulls();
    expect(
      new Set(
        household()
          .inkPulls()
          .map(({ pageId }) => pageId),
      ),
    ).toEqual(kept);
    expect(
      household()
        .inkPulls()
        .every(({ cursor }) => cursor === 9),
    ).toBe(true);
  });

  it("keeps the strokes of the pages it keeps, and only those", async () => {
    sync.followInk(day);
    await caughtUp();
    answerInkPulls();

    household().update(strokeRow(10, first, day), strokeRow(11, second, farAhead));

    expect(strokeIds()).toEqual([first]);
    expect([...store.rows.keys()]).toContain(`stroke ${first}`);
    expect([...store.rows.keys()]).not.toContain(`stroke ${second}`);
  });

  it("keeps the strokes sent for every page it keeps as they're committed, to show them offline", async () => {
    sync.followInk(day);
    await caughtUp();
    answerInkPulls();

    household().update(strokeRow(10, first, dayAfter));
    household().closeWith(1006);

    expect(strokeIds()).toEqual([first]);
    expect([...store.rows.keys()]).toContain(`stroke ${first}`);
    expect(store.cursors.get(dayAfter)).toBe(10n);
    expect(sync.canOpenPage(dayAfter)).toBe(true);
    launch();
    await started();
    expect(strokeIds()).toEqual([first]);
    household().welcome(10);
    household().reply([], 10);
    answerInkPulls();
    expect(household().inkPulls()).toContainEqual({ pageId: dayAfter, cursor: 10 });
  });

  it("keeps the strokes of the pages it shows, though they aren't among those it keeps", async () => {
    sync.followInk(farAhead);
    for (let index = 0; index < recentPagesKept; index++) {
      vi.advanceTimersByTime(1);
      sync.showInk(itemPageId(`019a8f4e-5c00-7000-8000-${String(index).padStart(12, "0")}`));
    }
    await caughtUp();
    answerInkPulls();

    household().update(strokeRow(10, first, farAhead));
    vi.advanceTimersByTime(1);
    sync.showInk(itemPageId("019a8f4e-5c00-7000-8000-0000000000ff"));

    expect(keptNow().has(farAhead)).toBe(false);
    expect(strokeIds()).toEqual([first]);
    expect(store.cursors.get(farAhead)).toBe(10n);
  });

  it("forgets a page's strokes once it no longer keeps the page, but not those not yet sent", async () => {
    sync.followInk(dayAfter);
    await caughtUp();
    answerInkPulls((pageId) => (pageId === day ? [strokeRow(3, first, day)] : []));
    household().closeWith(1006);
    const drawnOffline = sync.addStroke(day, { drawnAt: Date.now(), ...drawn });

    date = "2026-12-20";
    sync.followInk(dayPageId(date));

    expect(strokeIds()).toEqual([drawnOffline]);
    expect([...store.rows.keys()]).not.toContain(`stroke ${first}`);
    expect(store.cursors.has(day)).toBe(false);
    expect(sync.getState().inkHeld?.has(day)).toBe(false);
    vi.advanceTimersByTime(longestReconnectDelay);
    household().welcome(9);
    const sent = household()
      .pushes()
      .flatMap(({ changes }) => changes);
    expect(sent.map(({ change }) => change.case)).toContain("strokeAdd");
  });

  it("forgets a page deleted while it was away, and stops keeping it, though it's still shown", async () => {
    const added = "019a8f4e-5c00-7000-8000-0000000000c2";
    sync.followInk(added);
    await caughtUp([spaceRow(1, inbox), pageRow(2, { id: added, kind: PageKind.ITEM })]);
    answerInkPulls((pageId) => (pageId === added ? [strokeRow(3, first, added)] : []));
    sync.followInk(day);
    sync.showInk(added);
    household().closeWith(1006);
    vi.advanceTimersByTime(longestReconnectDelay);

    household().welcome(10);
    household().reply([pageGoneRow(10, added)], 10);
    answerInkPulls();
    sync.followInk(added);
    answerInkPulls();

    expect(strokeIds()).toEqual([]);
    expect([...store.rows.keys()]).not.toContain(`stroke ${first}`);
    expect(store.cursors.has(added)).toBe(false);
    expect(store.opened.has(added)).toBe(false);
    expect(sync.getState().inkHeld?.has(added)).toBe(false);
    launch();
    await started();
    household().welcome(10);
    household().reply([], 10);
    answerInkPulls();
    expect(
      household()
        .inkPulls()
        .map(({ pageId }) => pageId),
    ).not.toContain(added);
  });

  it("forgets when a page was opened once it's not among those opened most recently", async () => {
    sync.followInk(farAhead);
    expect(store.opened.has(farAhead)).toBe(true);

    for (let index = 0; index < recentPagesKept; index++) {
      vi.advanceTimersByTime(1);
      sync.followInk(itemPageId(`019a8f4e-5c00-7000-8000-${String(index).padStart(12, "0")}`));
    }

    expect(store.opened.has(farAhead)).toBe(false);
    expect(store.opened.size).toBe(recentPagesKept);
  });

  it("opens without a connection only the pages whose ink it holds", async () => {
    sync.followInk(day);
    await started();
    expect(sync.canOpenPage(day)).toBe(false);
    household().welcome(2);
    household().reply([spaceRow(1, inbox), spaceRow(2, home)], 2);
    expect(sync.canOpenPage(farAhead)).toBe(true);
    answerInkPulls();

    household().closeWith(1006);

    expect(sync.canOpenPage(day)).toBe(true);
    expect(sync.canOpenPage(farAhead)).toBe(false);
  });

  it("opens any page without a connection on a device that keeps no ink", () => {
    const keepsNothing = new HouseholdSync({ memberId: me, connect });

    expect(keepsNothing.canOpenPage(farAhead)).toBe(true);
  });

  it("opens any page until it has read what it kept", async () => {
    let loaded: (kept: KeptHousehold) => void = () => undefined;
    store.load = () =>
      new Promise((resolve) => {
        loaded = resolve;
      });

    sync.start();
    expect(sync.canOpenPage(farAhead)).toBe(true);
    loaded({ rows: [], cursors: new Map(), opened: new Map(), generation: "" });
    await vi.advanceTimersByTimeAsync(0);

    expect(sync.canOpenPage(farAhead)).toBe(false);
  });

  it("opens without a connection a fresh note's page, and pages it made that aren't sent yet", async () => {
    const known = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: home.id, title: "Ideas" };
    await caughtUp([spaceRow(1, inbox), spaceRow(2, home), itemRow(3, known)]);
    household().closeWith(1006);
    const freshNote = newId();

    sync.startFreshNote({ noteId: freshNote, spaceId: home.id });
    const note = itemPageId(sync.addNote(home.id, "Garden plans"));
    const task = itemPageId(sync.addTask(home.id, "Buy seeds"));
    const added = sync.addNotePage(known.id);

    expect(sync.canOpenPage(itemPageId(freshNote))).toBe(true);
    expect(sync.canOpenPage(note)).toBe(true);
    expect(sync.canOpenPage(task)).toBe(true);
    expect(sync.canOpenPage(added)).toBe(true);
    expect(sync.canOpenPage(itemPageId(known.id))).toBe(false);
  });

  it("opens what it made offline after a launch, until the household has it", async () => {
    const unsent = new KeptChanges();
    const launchKeepingChanges = () => {
      sync.stop();
      sync = new HouseholdSync({ memberId: me, connect, store, unsent, today: () => date });
    };
    launchKeepingChanges();
    await caughtUp();
    household().closeWith(1006);
    const noteId = newId();
    const page = itemPageId(noteId);
    sync.startFreshNote({ noteId, spaceId: home.id });
    sync.addStroke(page, { drawnAt: Date.now(), ...drawn });

    launchKeepingChanges();
    await started();
    expect(sync.canOpenPage(page)).toBe(true);

    household().welcome(2);
    household().reply([], 2);
    const note = { id: noteId, spaceId: home.id, title: "" };
    household().update(
      { seq: 3n, row: { case: "item", value: { kind: ItemKind.NOTE, ...note } } },
      pageRow(4, { id: page, kind: PageKind.ITEM, itemId: noteId }),
    );
    household().commit(household().lastPush(), {}, 3);
    household().closeWith(1006);

    expect(sync.canOpenPage(page)).toBe(false);
  });

  it("stops opening what it made offline once the household has sent it, before it's committed", async () => {
    const known = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: home.id, title: "Ideas" };
    await caughtUp([spaceRow(1, inbox), spaceRow(2, home), itemRow(3, known)]);
    household().closeWith(1006);
    const noteId = newId();
    const note = { id: noteId, spaceId: home.id, title: "" };
    sync.startFreshNote({ noteId, spaceId: home.id });
    sync.addStroke(itemPageId(noteId), { drawnAt: Date.now(), ...drawn });
    const added = sync.addNotePage(known.id);

    vi.advanceTimersByTime(longestReconnectDelay);
    household().welcome(3);
    household().reply([], 3);
    household().update(
      { seq: 4n, row: { case: "item", value: { kind: ItemKind.NOTE, ...note } } },
      pageRow(5, { id: added, kind: PageKind.ITEM, itemId: known.id }),
    );
    household().closeWith(1006);

    expect(sync.getState().unsaved).toBeGreaterThan(0);
    expect(sync.canOpenPage(itemPageId(noteId))).toBe(false);
    expect(sync.canOpenPage(added)).toBe(false);
  });

  it("never counts a calendar page as made here, since every device names it by its date", async () => {
    await caughtUp();
    household().closeWith(1006);

    sync.addStroke(farAhead, { drawnAt: Date.now(), ...drawn });

    expect(sync.canOpenPage(farAhead)).toBe(false);
  });

  it("keeps its own strokes once committed, though it shows another page", async () => {
    sync.followInk(day);
    await caughtUp([spaceRow(1, inbox), spaceRow(2, home), pageRow(2, { id: day })]);
    answerInkPulls();
    sync.followInk(dayAfter);
    answerInkPulls();

    const strokeId = sync.addStroke(day, { drawnAt: Date.now(), ...drawn });
    household().commit(household().lastPush(), {}, 20);

    expect(strokeIds()).toEqual([strokeId]);
    expect([...store.rows.keys()]).toContain(`stroke ${strokeId}`);

    sync.eraseStrokes([strokeId]);
    household().commit(household().lastPush(), {}, 21);

    expect(strokeIds()).toEqual([]);
    expect([...store.rows.keys()]).not.toContain(`stroke ${strokeId}`);
  });
});

describe("turning tasks", () => {
  const personal = {
    id: "019a8f4e-5c00-7000-8000-0000000000a3",
    kind: SpaceKind.PERSONAL,
    ownerId: me,
    name: "Personal",
    calendarMemberId: me,
    calendarState: CalendarState.SYNCING,
  };
  const dentist = {
    id: "019a8f4e-5c00-7000-8000-0000000000d1",
    spaceId: personal.id,
    title: "Dentist",
    date: "2026-11-20",
    time: "19:00",
    repeat: "FREQ=WEEKLY",
    repeatFrom: RepeatFrom.SCHEDULE,
  };
  const party = { id: "019a8f4e-5c00-7000-8000-0000000000c1", spaceId: inbox.id, title: "Party" };
  const food = { id: "019a8f4e-5c00-7000-8000-0000000000c2", spaceId: inbox.id, title: "Food" };
  const cake = { id: "019a8f4e-5c00-7000-8000-0000000000c3", spaceId: inbox.id, title: "Cake" };
  const drinks = { id: "019a8f4e-5c00-7000-8000-0000000000c4", spaceId: inbox.id, title: "Drinks" };

  function stickerId(seq: number) {
    return `019a8f4e-5c00-7000-8000-0000000001${String(seq).padStart(2, "0")}`;
  }

  function stuck(seq: number, itemId: string, pageId: string, occurrence = "") {
    const value = { id: stickerId(seq), pageId, itemId, occurrence, x: 36, y: 36 + seq };
    return { seq: BigInt(seq), row: { case: "sticker" as const, value } };
  }

  function onDay(seq: number, itemId: string, date: string) {
    return [
      pageRow(seq, { id: dayPageId(date), kind: PageKind.DAY, ...a4Portrait }),
      stuck(seq + 10, itemId, dayPageId(date), date),
    ];
  }

  function changesIn(push: Push) {
    return push.changes.map(({ change }) => ({ case: change.case, value: change.value }));
  }

  function stickersOf(itemId: string) {
    return [...sync.getState().stickers.values()].filter((sticker) => sticker.itemId === itemId);
  }

  const dentistRows = () => [
    spaceRow(1, inbox),
    spaceRow(2, personal),
    itemRow(4, dentist),
    ...onDay(20, dentist.id, dentist.date),
  ];

  it("turns a task into a note at once, taking its stickers off the calendar", () => {
    const reference = stuck(40, dentist.id, itemPageId(party.id));
    startUpToDate(
      [...dentistRows(), itemRow(41, { ...party, spaceId: personal.id }), reference],
      41,
    );

    sync.turnIntoNote(dentist.id);

    const push = household().lastPush();
    const [turn, ...removals] = changesIn(push);
    expect(turn).toEqual({
      case: "itemSetKind",
      value: expect.objectContaining({ itemId: dentist.id, kind: ItemKind.NOTE }),
    });
    expect(removals).toEqual([
      { case: "stickerRemove", value: expect.objectContaining({ stickerId: stickerId(30) }) },
    ]);
    expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
    expect(sync.getState().items.get(dentist.id)).toMatchObject({
      kind: ItemKind.NOTE,
      title: "Dentist",
      date: "",
      time: "",
      repeat: "",
    });
    expect(stickersOf(dentist.id).map(({ id, kind }) => ({ id, kind }))).toEqual([
      { id: stickerId(40), kind: StickerKind.NOTE },
    ]);
  });

  it("turns a task into one event at once, with its calendar stickers on the day it starts here", () => {
    startUpToDate(dentistRows(), 30);

    sync.turnIntoEvent(dentist.id, {
      time: { allDay: true, startsOn: "2026-11-21", endsOn: "2026-11-21" },
      spaceId: personal.id,
    });

    const changes = changesIn(household().lastPush());
    expect(changes[0]).toEqual({
      case: "itemSetKind",
      value: expect.objectContaining({
        itemId: dentist.id,
        kind: ItemKind.EVENT,
        startsOn: "2026-11-21",
        endsOn: "2026-11-21",
      }),
    });
    expect(sync.getState().items.get(dentist.id)).toMatchObject({
      kind: ItemKind.EVENT,
      date: "2026-11-21",
      time: "",
      repeat: "",
      startsOn: "2026-11-21",
    });
    const stickers = stickersOf(dentist.id);
    expect(stickers.map(({ pageId, occurrence, kind }) => [pageId, occurrence, kind])).toEqual([
      ["day:2026-11-21", "2026-11-21", StickerKind.EVENT],
    ]);
  });

  it("moves an Inbox task to a space with a calendar, with the items under it, before turning it", () => {
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, personal),
        itemRow(4, party),
        itemRow(5, { ...food, parentId: party.id }),
        itemRow(6, { ...cake, parentId: food.id }),
        pageRow(7, { id: itemPageId(party.id), kind: PageKind.ITEM, itemId: party.id }),
        pageRow(8, { id: itemPageId(food.id), kind: PageKind.ITEM, itemId: food.id }),
        stuck(11, food.id, itemPageId(party.id)),
        stuck(12, cake.id, itemPageId(food.id)),
      ],
      12,
    );

    sync.turnIntoEvent(food.id, {
      time: { allDay: true, startsOn: "2026-11-21", endsOn: "2026-11-21" },
      spaceId: personal.id,
    });

    const changes = changesIn(household().lastPush()).filter(
      ({ case: kind }) => kind !== "pageCreate",
    );
    const changed = (value: object) => expect.objectContaining(value);
    expect(changes.slice(0, 4)).toEqual([
      { case: "itemSetParent", value: changed({ itemId: food.id, parentId: "" }) },
      { case: "itemMove", value: changed({ itemId: food.id, spaceId: personal.id }) },
      { case: "itemSetKind", value: changed({ kind: ItemKind.EVENT }) },
      { case: "stickerRemove", value: changed({ stickerId: stickerId(11) }) },
    ]);
    const { items } = sync.getState();
    expect(items.get(cake.id)).toMatchObject({ parentId: food.id, spaceId: personal.id });
    expect(items.get(food.id)).toMatchObject({
      kind: ItemKind.EVENT,
      parentId: "",
      spaceId: personal.id,
    });
    expect(stickersOf(cake.id).map(({ id }) => id)).toEqual([stickerId(12)]);
  });

  it("keeps the items under a task under the event it becomes, in their order", () => {
    startUpToDate(
      [
        spaceRow(1, inbox),
        spaceRow(2, personal),
        itemRow(4, { ...party, spaceId: personal.id, position: "V" }),
        itemRow(5, { ...food, spaceId: personal.id, parentId: party.id, position: "V" }),
        itemRow(6, { ...drinks, spaceId: personal.id, parentId: party.id, position: "W" }),
      ],
      6,
    );

    sync.turnIntoEvent(party.id, {
      time: { allDay: true, startsOn: "2026-11-21", endsOn: "2026-11-21" },
      spaceId: personal.id,
    });

    expect(listOf(personal.id)).toEqual([party.id]);
    expect(listOf(personal.id, party.id)).toEqual([food.id, drinks.id]);
  });

  describe("into a note, with lines under the task", () => {
    const seeds = {
      id: "019a8f4e-5c00-7000-8000-0000000000e1",
      spaceId: personal.id,
      title: "Seeds",
    };
    const order = "019a8f4e-5c00-7000-8000-0000000000e2";
    const carrots = "019a8f4e-5c00-7000-8000-0000000000e3";
    const seedsPage = itemPageId(seeds.id);
    const seedRows = () => [
      spaceRow(1, inbox),
      spaceRow(2, personal),
      itemRow(4, seeds),
      lineRow(5, {
        id: carrots,
        spaceId: personal.id,
        parentId: seeds.id,
        markdown: "- Carrots",
        position: "W",
      }),
      lineRow(6, {
        id: order,
        spaceId: personal.id,
        parentId: seeds.id,
        markdown: "# Order",
        position: "V",
      }),
      itemRow(7, { ...food, spaceId: personal.id, parentId: seeds.id }),
    ];

    function written(push: Push) {
      const [group] = push.changes.flatMap(({ change }) =>
        change.case === "textGroupCreate" ? [change.value] : [],
      );
      const blocks = push.changes.flatMap(({ change }) =>
        change.case === "textBlockCreate" ? [change.value] : [],
      );
      return { changes: changesIn(push), group, blocks };
    }

    it("deletes them, turns it, and writes them as one text at the top of its first page, in one action", () => {
      startUpToDate(seedRows(), 7);

      sync.turnIntoNote(seeds.id);

      const push = household().lastPush();
      const { changes, group, blocks } = written(push);
      expect(changes.slice(0, 4)).toEqual([
        { case: "listLineDelete", value: expect.objectContaining({ lineId: order }) },
        { case: "listLineDelete", value: expect.objectContaining({ lineId: carrots }) },
        { case: "itemSetKind", value: expect.objectContaining({ kind: ItemKind.NOTE }) },
        { case: "pageCreate", value: expect.objectContaining({ pageId: seedsPage }) },
      ]);
      expect(group).toMatchObject({
        pageId: seedsPage,
        x: pageMargin,
        y: noteHeadRoom,
        width: a4Portrait.width - 2 * pageMargin,
      });
      const [first, second] = blocks;
      expect([first?.markdown, second?.markdown]).toEqual(["# Order", "- Carrots"]);
      expect((first?.order ?? "") < (second?.order ?? "")).toBe(true);
      expect(new Set(push.changes.map(({ actionId }) => actionId)).size).toBe(1);
    });

    it("puts a sticker for each item under it below the text, measured as it will show", () => {
      startUpToDate(seedRows(), 7);

      sync.turnIntoNote(seeds.id);

      const { changes, group, blocks } = written(household().lastPush());
      const placed = changes.find(({ case: kind }) => kind === "stickerPlace")?.value;
      const { x, y, width } = group ?? {};
      const height = estimateTextHeight(
        create(TextGroupSchema, { id: group?.groupId, x, y, width }),
        blocks.map(({ blockId, order, markdown }) =>
          create(TextBlockSchema, { id: blockId, order, markdown }),
        ),
      );
      expect(placed).toMatchObject({
        pageId: seedsPage,
        itemId: food.id,
        x: pageMargin,
        y: noteHeadRoom + height + stickerGap,
      });
    });

    it("puts the text below the stickers already on the task's page", () => {
      startUpToDate(
        [
          ...seedRows(),
          pageRow(8, { id: seedsPage, kind: PageKind.ITEM, itemId: seeds.id }),
          {
            seq: 11n,
            row: {
              case: "sticker",
              value: { ...stuck(11, food.id, seedsPage).row.value, kind: StickerKind.TASK, y: 120 },
            },
          },
        ],
        11,
      );

      sync.turnIntoNote(seeds.id);

      const { changes, group } = written(household().lastPush());
      const kinds = changes.map(({ case: kind }) => kind);
      expect(kinds).not.toContain("pageCreate");
      expect(kinds).not.toContain("stickerPlace");
      expect(group?.y).toBe(120 + itemStickerSize.height + stickerGap);
    });

    it("gives the items under a task with no lines a sticker on its first page, which takes its notebook's guides", () => {
      const ideas = "019a8f4e-5c00-7000-8000-0000000000e4";
      startUpToDate(
        [
          ...seedRows().filter(({ row }) => row?.case !== "listLine"),
          {
            seq: 8n,
            row: {
              case: "item",
              value: { id: ideas, kind: ItemKind.NOTE, spaceId: personal.id, title: "Ideas" },
            },
          },
          pageRow(9, { id: itemPageId(ideas), kind: PageKind.ITEM, itemId: ideas, guides: "dots" }),
        ],
        9,
      );

      sync.turnIntoNote(seeds.id);

      const changes = changesIn(household().lastPush());
      expect(changes.map(({ case: kind }) => kind)).not.toContain("textGroupCreate");
      const created = changes.find(({ case: kind }) => kind === "pageCreate")?.value;
      expect(created).toMatchObject({ pageId: seedsPage, guides: "dots" });
      const placed = changes.find(({ case: kind }) => kind === "stickerPlace")?.value;
      expect(placed).toMatchObject({
        pageId: seedsPage,
        itemId: food.id,
        x: pageMargin,
        y: noteHeadRoom,
      });
    });
  });

  it("puts a task back as it was when the household refuses turning it", () => {
    startUpToDate(dentistRows(), 30);

    sync.turnIntoNote(dentist.id);
    const push = household().lastPush();
    household().commit(push, { [push.changes[0]?.changeId ?? ""]: "Only a task can be turned." });

    expect(sync.getState().items.get(dentist.id)).toMatchObject({
      kind: ItemKind.TASK,
      date: dentist.date,
    });
    expect(stickersOf(dentist.id)).toHaveLength(1);
  });
});
