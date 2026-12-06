import type { MessageInitShape } from "@bufbuild/protobuf";
import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { spacePageId } from "@foyer/shared";
import { type Item, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { MemberSchema } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { type Space, SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import {
  type Sticker,
  StickerKind,
  StickerSchema,
} from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { type Completion, CompletionSchema } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type CardContents,
  type CardSource,
  cardContents,
  cardLabel,
} from "../src/cards/card-contents";

const zone = process.env.TZ;

beforeEach(() => {
  process.env.TZ = "America/Santo_Domingo";
});

afterEach(() => {
  process.env.TZ = zone;
});

const now = new Date("2026-12-02T15:00:00-04:00");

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

function sticker(itemId: string, spaceId: string, y: number) {
  const pageId = spacePageId(spaceId, 1);
  return create(StickerSchema, {
    id: `s${itemId}`,
    pageId,
    itemId,
    x: 36,
    y,
    kind: StickerKind.TASK,
  });
}

function ticked(itemId: string) {
  return create(CompletionSchema, { id: `c${itemId}`, itemId });
}

function source({
  items = [],
  stickers = [],
  completions = [],
  spaces = [inbox, garden, home],
}: {
  items?: Item[];
  stickers?: Sticker[];
  completions?: Completion[];
  spaces?: Space[];
}): CardSource {
  return {
    memberId: alex.id,
    members: [alex, sam],
    spaces,
    items: new Map(items.map((item) => [item.id, item])),
    stickers: new Map(stickers.map((stuck) => [stuck.id, stuck])),
    completions: new Map(completions.map((completion) => [completion.id, completion])),
  };
}

function contentsOf<K extends CardContents["kind"]>(
  kind: K,
  shown: CardContents | null,
): Extract<CardContents, { kind: K }> {
  if (shown?.kind !== kind) throw new Error(`Expected ${kind}'s card, got ${shown?.kind}.`);
  return shown as Extract<CardContents, { kind: K }>;
}

describe("Today's card", () => {
  it("shows the device's date, and the day's open tasks, overdue first, as Today lists them", () => {
    const items = [
      task("a", home.id, { date: "2026-12-02" }),
      task("b", inbox.id, { date: "2026-11-30" }),
      task("c", home.id, { date: "2026-12-02" }),
      task("d", home.id, { date: "2026-12-03" }),
      task("e", garden.id),
    ];

    const today = contentsOf(
      "today",
      cardContents({ kind: "today" }, source({ items, completions: [ticked("c")] }), now),
    );

    expect(today.date).toBe("2026-12-02");
    expect(today.tasks.map(({ id }) => id)).toEqual(["b", "a"]);
    expect(today.taskCount).toBe(2);
  });

  it("shows the event with times on now, the one that started last among several", () => {
    const items = [
      event("Work", home.id, { at: ["2026-12-02T09:00:00-04:00", "2026-12-02T17:00:00-04:00"] }),
      event("Yoga", home.id, { at: ["2026-12-02T14:30:00-04:00", "2026-12-02T15:30:00-04:00"] }),
      event("Dentist", home.id, { at: ["2026-12-02T16:30:00-04:00", "2026-12-02T17:30:00-04:00"] }),
    ];

    const today = contentsOf("today", cardContents({ kind: "today" }, source({ items }), now));

    expect(today.event).toEqual({
      title: "Yoga",
      startsAt: Date.parse("2026-12-02T14:30:00-04:00"),
    });
  });

  it("shows the next event with times to start today when none is on now", () => {
    const items = [
      event("Breakfast", home.id, {
        at: ["2026-12-02T08:00:00-04:00", "2026-12-02T09:00:00-04:00"],
      }),
      event("Away", home.id, { on: ["2026-12-01", "2026-12-03"] }),
      event("Dentist", home.id, { at: ["2026-12-02T16:30:00-04:00", "2026-12-02T17:30:00-04:00"] }),
      event("Tomorrow", home.id, {
        at: ["2026-12-03T10:00:00-04:00", "2026-12-03T11:00:00-04:00"],
      }),
    ];

    const today = contentsOf("today", cardContents({ kind: "today" }, source({ items }), now));

    expect(today.event?.title).toBe("Dentist");
  });

  it("shows an event that lasts all day once no event with times is left today, and none without", () => {
    const items = [
      event("Breakfast", home.id, {
        at: ["2026-12-02T08:00:00-04:00", "2026-12-02T09:00:00-04:00"],
      }),
      event("Away", home.id, { on: ["2026-12-01", "2026-12-03"] }),
    ];

    const away = contentsOf("today", cardContents({ kind: "today" }, source({ items }), now));
    const none = contentsOf("today", cardContents({ kind: "today" }, source({}), now));

    expect(away.event).toEqual({ title: "Away", startsAt: null });
    expect(none.event).toBeNull();
  });

  it("leaves out what's in spaces that aren't listed, such as archived ones", () => {
    const items = [
      task("a", home.id, { date: "2026-12-02" }),
      event("Dentist", home.id, { at: ["2026-12-02T16:30:00-04:00", "2026-12-02T17:30:00-04:00"] }),
    ];

    const today = contentsOf(
      "today",
      cardContents({ kind: "today" }, source({ items, spaces: [inbox, garden] }), now),
    );

    expect(today.tasks).toEqual([]);
    expect(today.event).toBeNull();
  });
});

describe("the Calendar's card", () => {
  it("shows the device's month in weeks from Monday, with today and the days of other months", () => {
    const calendar = contentsOf("calendar", cardContents({ kind: "calendar" }, source({}), now));

    expect(calendar.month).toBe("2026-12");
    expect(calendar.days).toHaveLength(35);
    expect(calendar.days[0]).toEqual({
      date: "2026-11-30",
      inMonth: false,
      today: false,
      events: false,
    });
    expect(calendar.days.at(-1)?.date).toBe("2027-01-03");
    expect(calendar.days.filter(({ today }) => today).map(({ date }) => date)).toEqual([
      "2026-12-02",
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
      cardContents({ kind: "calendar" }, source({ items }), now),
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

describe("the Inbox's card", () => {
  it("counts and lists what waits in the member's Inbox: its open tasks in order, then its notes", () => {
    const items = [
      task("a", inbox.id),
      task("b", inbox.id),
      task("done", inbox.id),
      task("under", inbox.id, { parentId: "a" }),
      note("n", inbox.id),
      task("sams", samsInbox.id),
      task("home", home.id),
    ];
    const stickers = [sticker("a", inbox.id, 200), sticker("b", inbox.id, 100)];

    const card = contentsOf(
      "inbox",
      cardContents(
        { kind: "inbox" },
        source({
          items,
          stickers,
          completions: [ticked("done")],
          spaces: [inbox, samsInbox, home],
        }),
        now,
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
        now,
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
      cardContents({ kind: "space", spaceId: garden.id }, source({}), now),
    );

    expect(card.seenBy.map(({ name }) => name)).toEqual(["Alex"]);
  });

  it("has no card for the Inbox as a space, or for a space that isn't listed", () => {
    expect(cardContents({ kind: "space", spaceId: inbox.id }, source({}), now)).toBeNull();
    expect(
      cardContents({ kind: "space", spaceId: home.id }, source({ spaces: [inbox] }), now),
    ).toBeNull();
  });
});

describe("cardLabel", () => {
  it("names Today's card by the event that matters now and how many tasks are left", () => {
    const items = [
      task("a", home.id, { date: "2026-12-02" }),
      event("Dentist", home.id, { at: ["2026-12-02T16:30:00-04:00", "2026-12-02T17:30:00-04:00"] }),
    ];
    const today = cardContents({ kind: "today" }, source({ items }), now);
    const empty = cardContents({ kind: "today" }, source({}), now);
    const away = cardContents(
      { kind: "today" },
      source({ items: [event("Away", home.id, { on: ["2026-12-02", "2026-12-02"] })] }),
      now,
    );

    expect(today && cardLabel(today, "en-GB")).toBe("Today: Dentist at 16:30, 1 task");
    expect(empty && cardLabel(empty, "en-GB")).toBe("Today: 0 tasks");
    expect(away && cardLabel(away, "en-GB")).toBe("Today: Away all day, 0 tasks");
  });

  it("names the Calendar's card by its month, the Inbox's by what waits, and a space's by its counts", () => {
    const items = [task("a", inbox.id), note("n", home.id), task("b", home.id)];
    const shown = (place: Parameters<typeof cardContents>[0]) => {
      const contents = cardContents(place, source({ items }), now);
      return contents && cardLabel(contents, "en-GB");
    };

    expect(shown({ kind: "calendar" })).toBe("Calendar, December 2026");
    expect(shown({ kind: "inbox" })).toBe("Inbox, 1 to sort");
    expect(shown({ kind: "space", spaceId: home.id })).toBe("Home, 1 open, 1 note");
    expect(shown({ kind: "space", spaceId: garden.id })).toBe("Garden plans, 0 open, 0 notes");
  });
});
