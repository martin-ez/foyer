import type { MessageInitShape } from "@bufbuild/protobuf";
import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  BudgetKind,
  type Item,
  ItemKind,
  ItemSchema,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { MemberSchema } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { type Space, SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { type Completion, CompletionSchema } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  budgetFoot,
  type CardContents,
  type CardSource,
  cardContents,
  cardLabel,
  monthDays,
} from "../src/cards/card-contents";
import { untitledNoteTitle } from "../src/notebook/notes";

const zone = process.env.TZ;

beforeEach(() => {
  process.env.TZ = "America/Santo_Domingo";
});

afterEach(() => {
  process.env.TZ = zone;
});

const today = "2026-12-02";

const alex = create(MemberSchema, { id: "019a8f4e-5c00-7000-8000-000000000001", name: "Alex" });
const sam = create(MemberSchema, { id: "019a8f4e-5c00-7000-8000-000000000002", name: "Sam" });

const inbox = create(SpaceSchema, { id: "inbox", kind: SpaceKind.INBOX, ownerId: alex.id });
const samsInbox = create(SpaceSchema, { id: "sams-inbox", kind: SpaceKind.INBOX, ownerId: sam.id });
const home = create(SpaceSchema, { id: "home", kind: SpaceKind.SHARED, name: "Home" });
const garden = create(SpaceSchema, {
  id: "garden",
  kind: SpaceKind.PERSONAL,
  ownerId: alex.id,
  name: "Garden plans",
});

const budget = create(SpaceSchema, {
  id: "budget",
  kind: SpaceKind.BUDGET,
  name: "Budget",
  colour: "ochre",
  currency: "USD",
});

type ItemFields = MessageInitShape<typeof ItemSchema>;

function task(id: string, spaceId: string, extra: ItemFields = {}) {
  return create(ItemSchema, { id, kind: ItemKind.TASK, spaceId, title: `Task ${id}`, ...extra });
}

function note(id: string, spaceId: string, extra: ItemFields = {}) {
  return create(ItemSchema, { id, kind: ItemKind.NOTE, spaceId, title: `Note ${id}`, ...extra });
}

function event(
  title: string,
  spaceId: string,
  time: { on?: [string, string]; at?: [string, string] },
) {
  return create(ItemSchema, {
    id: title,
    kind: ItemKind.EVENT,
    spaceId,
    title,
    startsOn: time.on?.[0] ?? "",
    endsOn: time.on?.[1] ?? "",
    ...(time.at
      ? {
          startsAt: timestampFromMs(Date.parse(time.at[0])),
          endsAt: timestampFromMs(Date.parse(time.at[1])),
        }
      : {}),
  });
}

function budgetItem(
  title: string,
  budgetKind: BudgetKind,
  dollars: number,
  repeat: string,
  extra: ItemFields = {},
) {
  return create(ItemSchema, {
    id: title,
    kind: ItemKind.BUDGET,
    spaceId: budget.id,
    title,
    budgetKind,
    amount: BigInt(dollars * 100),
    repeat,
    ...extra,
  });
}

function ticked(itemId: string) {
  return create(CompletionSchema, { id: `c${itemId}`, itemId });
}

function source({
  items = [],
  completions = [],
  spaces = [inbox, garden, home],
  budgetItems = [],
}: {
  items?: Item[];
  completions?: Completion[];
  spaces?: Space[];
  budgetItems?: Item[];
}): CardSource {
  return {
    memberId: alex.id,
    members: [alex, sam],
    spaces,
    items: new Map(items.map((item) => [item.id, item])),
    completions: new Map(completions.map((completion) => [completion.id, completion])),
    budget,
    budgetItems: new Map(budgetItems.map((item) => [item.id, item])),
  };
}

function contentsOf<K extends CardContents["kind"]>(
  kind: K,
  shown: CardContents | null,
): Extract<CardContents, { kind: K }> {
  if (shown?.kind !== kind) throw new Error(`Expected ${kind}'s card, got ${shown?.kind}.`);
  return shown as Extract<CardContents, { kind: K }>;
}

describe("the Calendar's card", () => {
  it("shows the device's month in weeks from Monday, with today, the days gone by and the days of other months", () => {
    const calendar = contentsOf("calendar", cardContents({ kind: "calendar" }, source({}), today));

    expect(calendar.month).toBe("2026-12");
    expect(calendar.days).toHaveLength(35);
    expect(calendar.days[0]).toEqual({
      date: "2026-11-30",
      inMonth: false,
      today: false,
      past: true,
      events: false,
    });
    expect(calendar.days.at(-1)?.date).toBe("2027-01-03");
    expect(calendar.days.filter(({ today }) => today).map(({ date }) => date)).toEqual([
      "2026-12-02",
    ]);
    expect(calendar.days.filter(({ past }) => past).map(({ date }) => date)).toEqual([
      "2026-11-30",
      "2026-12-01",
    ]);
  });

  it("marks each day some event happens on, in the device's time zone", () => {
    const items = [
      event("Away", home.id, { on: ["2026-12-07", "2026-12-09"] }),
      event("Late", home.id, { at: ["2026-12-15T23:00:00-04:00", "2026-12-16T00:00:00-04:00"] }),
      event("Overnight", garden.id, {
        at: ["2026-12-20T22:00:00-04:00", "2026-12-21T06:00:00-04:00"],
      }),
      event("Last year", home.id, { on: ["2026-11-29", "2026-11-30"] }),
    ];

    const calendar = contentsOf(
      "calendar",
      cardContents({ kind: "calendar" }, source({ items }), today),
    );

    expect(calendar.days.filter(({ events }) => events).map(({ date }) => date)).toEqual([
      "2026-11-30",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-15",
      "2026-12-20",
      "2026-12-21",
    ]);
  });
});

describe("monthDays", () => {
  it("lays out any month in weeks from Monday, with its events, and today only if it's there", () => {
    const items = [event("Valentine's", home.id, { on: ["2027-02-14", "2027-02-14"] })];

    const february = monthDays("2027-02", items, "2026-12-02");

    expect(february.map(({ date }) => date)).toEqual(
      Array.from({ length: 28 }, (_, index) => `2027-02-${String(index + 1).padStart(2, "0")}`),
    );
    expect(february.every(({ inMonth, today }) => inMonth && !today)).toBe(true);
    expect(february.filter(({ events }) => events).map(({ date }) => date)).toEqual(["2027-02-14"]);
    const march = monthDays("2027-03", [], "2027-03-31");
    expect(march.filter(({ today }) => today).map(({ date }) => date)).toEqual(["2027-03-31"]);
    expect(march.at(-1)).toEqual({
      date: "2027-04-04",
      inMonth: false,
      today: false,
      past: false,
      events: false,
    });
    expect(march.filter(({ past }) => past)).toHaveLength(30);
  });
});

describe("the Inbox's card", () => {
  it("counts and lists what waits at the top of the member's Inbox: its open tasks in order, then its notes", () => {
    const items = [
      task("a", inbox.id, { position: "W" }),
      task("b", inbox.id, { position: "V" }),
      task("done", inbox.id),
      task("under", inbox.id, { parentId: "a" }),
      note("n", inbox.id),
      task("in-note", inbox.id, { parentId: "n" }),
      task("sams", samsInbox.id),
      task("home", home.id),
    ];

    const card = contentsOf(
      "inbox",
      cardContents(
        { kind: "inbox" },
        source({
          items,
          completions: [ticked("done")],
          spaces: [inbox, samsInbox, home],
        }),
        today,
      ),
    );

    expect(card.memberId).toBe(alex.id);
    expect(card.waiting).toBe(3);
    expect(card.items).toEqual([
      { id: "b", title: "Task b", kind: "task" },
      { id: "a", title: "Task a", kind: "task" },
      { id: "n", title: "Note n", kind: "note" },
    ]);
  });

  it("lists an untitled note by the day it was made on the device's clock", () => {
    const madeAt = timestampFromMs(Date.parse("2026-12-11T02:00:00Z"));
    const items = [note("n", inbox.id, { title: "", createdAt: madeAt })];

    const card = contentsOf("inbox", cardContents({ kind: "inbox" }, source({ items }), today));

    expect(card.items).toEqual([{ id: "n", title: untitledNoteTitle("2026-12-10"), kind: "note" }]);
  });
});

describe("a space's card", () => {
  it("shows a shared space with everyone's chips, its open tasks and its notes", () => {
    const items = [
      task("a", home.id),
      task("b", home.id, { parentId: "a" }),
      task("done", home.id),
      note("n", home.id),
      note("m", home.id, { parentId: "a" }),
      task("garden", garden.id),
    ];

    const card = contentsOf(
      "space",
      cardContents(
        { kind: "space", spaceId: home.id },
        source({ items, completions: [ticked("done")] }),
        today,
      ),
    );

    expect(card.space).toBe(home);
    expect(card.seenBy.map(({ name }) => name)).toEqual(["Alex", "Sam"]);
    expect(card.open).toBe(2);
    expect(card.notes).toBe(2);
  });

  it("shows a personal space with only its owner's chip", () => {
    const card = contentsOf(
      "space",
      cardContents({ kind: "space", spaceId: garden.id }, source({}), today),
    );

    expect(card.seenBy.map(({ name }) => name)).toEqual(["Alex"]);
  });

  it("has no card for the Inbox as a space, or for a space that isn't listed", () => {
    expect(cardContents({ kind: "space", spaceId: inbox.id }, source({}), today)).toBeNull();
    expect(
      cardContents({ kind: "space", spaceId: home.id }, source({ spaces: [inbox] }), today),
    ).toBeNull();
  });
});

describe("the Budget's card", () => {
  const monthly = "FREQ=MONTHLY";
  const plan = [
    budgetItem("Salary", BudgetKind.INCOME, 6_000, monthly, { date: "2026-12-01" }),
    budgetItem("Rent", BudgetKind.EXPENSE, 2_100, monthly, {
      date: "2026-12-28",
      paidByHand: true,
    }),
    budgetItem("Electricity", BudgetKind.EXPENSE, 120, monthly, {
      date: "2026-12-20",
      paidByHand: true,
    }),
    budgetItem("Car loan", BudgetKind.DEBT, 300, monthly, { date: "2026-12-05" }),
    budgetItem("Music", BudgetKind.SUBSCRIPTION, 120, "FREQ=YEARLY", { date: "2026-12-03" }),
    budgetItem("Groceries", BudgetKind.BUDGET, 600, monthly),
  ];

  it("shows everyone's chips, what goes out each month, and the bill paid by hand due first", () => {
    const card = contentsOf(
      "budget",
      cardContents({ kind: "space", spaceId: budget.id }, source({ budgetItems: plan }), today),
    );

    expect(card.space).toBe(budget);
    expect(card.seenBy.map(({ name }) => name)).toEqual(["Alex", "Sam"]);
    expect(card.out).toBe(313_000);
    expect(card.nextBill).toEqual({ title: "Electricity", date: "2026-12-20" });
  });

  it("has no next bill when every bill is paid automatically", () => {
    const automatic = plan.map((item) => create(ItemSchema, { ...item, paidByHand: false }));

    const card = contentsOf(
      "budget",
      cardContents(
        { kind: "space", spaceId: budget.id },
        source({ budgetItems: automatic }),
        today,
      ),
    );

    expect(card.nextBill).toBeNull();
  });

  it("says what goes out in whole units, and the next bill's day, with its month outside this one", () => {
    const card = contentsOf(
      "budget",
      cardContents({ kind: "space", spaceId: budget.id }, source({ budgetItems: plan }), today),
    );
    const nextMonth = { ...card, nextBill: { title: "Rent", date: "2027-01-04" } };

    expect(budgetFoot({ ...card, out: 576_049 }, "en-US")).toEqual({
      out: "$5,760 out a month",
      bill: { title: "Electricity", day: "Sun 20" },
    });
    expect(budgetFoot(nextMonth, "en-GB").bill).toEqual({ title: "Rent", day: "Mon 4 Jan" });
    expect(budgetFoot({ ...card, nextBill: null }, "en-US").bill).toBeNull();
  });
});

describe("cardLabel", () => {
  it("names the Calendar's card by its month, the Inbox's by what waits, and a space's by its counts", () => {
    const items = [task("a", inbox.id), note("n", home.id), task("b", home.id)];
    const shown = (place: Parameters<typeof cardContents>[0]) => {
      const contents = cardContents(place, source({ items }), today);
      return contents && cardLabel(contents, "en-GB");
    };

    expect(shown({ kind: "calendar" })).toBe("Calendar, December 2026");
    expect(shown({ kind: "inbox" })).toBe("Inbox, 1 to sort");
    expect(shown({ kind: "space", spaceId: home.id })).toBe("Home, 1 open, 1 note");
    expect(shown({ kind: "space", spaceId: garden.id })).toBe("Garden plans, 0 open, 0 notes");
  });

  it("names the Budget's card by what goes out each month and its next bill", () => {
    const electricity = budgetItem("Electricity", BudgetKind.EXPENSE, 120, "FREQ=MONTHLY", {
      date: "2026-12-20",
      paidByHand: true,
    });
    const shown = (budgetItems: Item[]) => {
      const contents = cardContents(
        { kind: "space", spaceId: budget.id },
        source({ budgetItems }),
        today,
      );
      return contents && cardLabel(contents, "en-US");
    };

    expect(shown([electricity])).toBe("Budget, $120 out a month, next bill Electricity on Sun 20");
    expect(shown([])).toBe("Budget, $0 out a month");
  });
});
