import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { calendarPageId, itemPageId } from "@foyer/shared";
import { type Item, ItemKind, ItemSchema } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { ListLineSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import { CalendarState, SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { StickerSchema } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { CompletionSchema } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import { describe, expect, it } from "vitest";
import { untitledNoteTitle } from "../src/notebook/notes";
import {
  changesIntoEvent,
  changesIntoNote,
  eventDraftOfTask,
  type Household,
  itemsDirectlyUnder,
  whyNotAnEvent,
} from "../src/tasks/turning";

const inbox = create(SpaceSchema, { id: "inbox", kind: SpaceKind.INBOX });
const personal = create(SpaceSchema, {
  id: "personal",
  kind: SpaceKind.PERSONAL,
  name: "Personal",
  calendarState: CalendarState.SYNCING,
});

function task(fields: Omit<MessageInitShape<typeof ItemSchema>, "$typeName"> = {}): Item {
  return create(ItemSchema, {
    id: "task",
    kind: ItemKind.TASK,
    spaceId: inbox.id,
    title: "Dentist",
    ...fields,
  });
}

function household(
  items: Item[],
  stickers: { itemId: string; pageId: string; occurrence?: string }[] = [],
  completions: { itemId: string }[] = [],
  lines: { parentId: string; markdown: string }[] = [],
): Household {
  return {
    listLines: new Map(
      lines.map((line, index) => [
        `l${index}`,
        create(ListLineSchema, { id: `l${index}`, ...line }),
      ]),
    ),
    items: new Map(items.map((item) => [item.id, item])),
    stickers: new Map(
      stickers.map((sticker, index) => [
        `s${index}`,
        create(StickerSchema, { id: `s${index}`, ...sticker }),
      ]),
    ),
    completions: new Map(
      completions.map((completion, index) => [
        `c${index}`,
        create(CompletionSchema, { id: `c${index}`, ...completion }),
      ]),
    ),
    spaces: [inbox, personal],
  };
}

describe("eventDraftOfTask", () => {
  it("lasts an hour from a task's time, on its date", () => {
    expect(eventDraftOfTask(task({ date: "2026-11-20", time: "19:00" }), "2026-11-17")).toEqual({
      allDay: false,
      startsOn: "2026-11-20",
      endsOn: "2026-11-20",
      startTime: "19:00",
      endTime: "20:00",
    });
  });

  it("ends the next day when the hour runs past midnight", () => {
    expect(
      eventDraftOfTask(task({ date: "2026-11-20", time: "23:30" }), "2026-11-17"),
    ).toMatchObject({ endsOn: "2026-11-21", endTime: "00:30" });
  });

  it("is all day on a task's date when it has no time, and today when it has no date", () => {
    expect(eventDraftOfTask(task({ date: "2026-11-20" }), "2026-11-17")).toMatchObject({
      allDay: true,
      startsOn: "2026-11-20",
      endsOn: "2026-11-20",
    });
    expect(eventDraftOfTask(task(), "2026-11-17")).toMatchObject({
      allDay: true,
      startsOn: "2026-11-17",
      endsOn: "2026-11-17",
    });
  });
});

describe("changesIntoNote", () => {
  it("says what a dated, repeating task loses, and the stickers that come off", () => {
    const dentist = task({ date: "2026-11-20", time: "19:00", repeat: "FREQ=WEEKLY" });
    const stickers = [
      { itemId: dentist.id, pageId: calendarPageId("day", "2026-11-20"), occurrence: "2026-11-20" },
    ];
    const under = task({ id: "card", title: "Find the card", parentId: dentist.id });

    const changes = changesIntoNote(
      dentist,
      household([dentist, under], stickers, [{ itemId: dentist.id }]),
    );

    expect(changes).toEqual([
      "Its date, time and repeat rule are cleared, since notes have no date.",
      "It comes off the calendar.",
      "The item under it stays.",
      "Its ticks are kept, but not shown.",
    ]);
  });

  it("says its text goes on the note's first page", () => {
    const seeds = task({ id: "seeds", title: "Seeds" });
    const lines = [{ parentId: seeds.id, markdown: "# Order" }];

    expect(changesIntoNote(seeds, household([seeds], [], [], lines))).toEqual([
      "Its text goes on the note's first page.",
    ]);
  });

  it("says nothing is cleared for a task with no date", () => {
    const capture = task();

    expect(changesIntoNote(capture, household([capture]))).toEqual([]);
  });
});

describe("changesIntoEvent", () => {
  it("says it moves to a space with a calendar, with the items under it going with it", () => {
    const party = task({ id: "party", title: "Party" });
    const food = task({
      id: "food",
      title: "Food",
      parentId: party.id,
      time: "19:00",
      date: "2026-11-20",
    });
    const cake = task({ id: "cake", title: "Cake", parentId: food.id });
    const drinks = task({ id: "drinks", title: "Drinks", parentId: food.id });
    const stickers = [{ itemId: food.id, pageId: itemPageId(party.id) }];

    const changes = changesIntoEvent(
      food,
      { spaceId: personal.id },
      household([party, food, cake, drinks], stickers),
    );

    expect(changes).toEqual([
      "It moves to Personal.",
      "It comes out of “Party”.",
      "Its time of day gives way to the event's time.",
      "It goes on the calendar, on its first day.",
      "It's added to the Google calendar of Personal.",
      "The 2 items under it go with it.",
    ]);
  });

  it("names an untitled note it comes out of by the day it was made", () => {
    const madeAt = timestampFromMs(Date.parse("2026-12-10T12:00:00Z"));
    const ideas = task({ id: "ideas", kind: ItemKind.NOTE, title: "", createdAt: madeAt });
    const cake = task({ id: "cake", title: "Cake", parentId: ideas.id });

    const changes = changesIntoEvent(cake, { spaceId: personal.id }, household([ideas, cake]));

    expect(changes).toContain(`It comes out of “${untitledNoteTitle("2026-12-10")}”.`);
  });

  it("says a repeating task becomes one event, with its stickers staying on the calendar", () => {
    const bins = task({ spaceId: personal.id, date: "2026-11-20", repeat: "FREQ=WEEKLY" });
    const stickers = [
      { itemId: bins.id, pageId: calendarPageId("day", "2026-11-20"), occurrence: "2026-11-20" },
    ];
    const under = task({ id: "bags", title: "Bags", spaceId: personal.id, parentId: bins.id });

    const changes = changesIntoEvent(
      bins,
      { spaceId: personal.id },
      household([bins, under], stickers),
    );

    expect(changes).toEqual([
      "It stops repeating, and becomes one event.",
      "Its stickers on the calendar stay, on the event's first day.",
      "It's added to the Google calendar of Personal.",
      "The item under it stays.",
    ]);
  });
});

describe("itemsDirectlyUnder", () => {
  it("lists the items right under an item, and not those deeper down", () => {
    const party = task({ id: "party", title: "Party" });
    const food = task({ id: "food", title: "Food", parentId: party.id });
    const cake = task({ id: "cake", title: "Cake", parentId: food.id });
    const drinks = task({ id: "drinks", title: "Drinks", parentId: party.id });

    const under = itemsDirectlyUnder(party, household([party, food, cake, drinks]));

    expect(under.map(({ id }) => id)).toEqual([food.id, drinks.id]);
  });
});

describe("whyNotAnEvent", () => {
  const allDay = { allDay: true, startsOn: "2026-11-17", endsOn: "2026-11-17" } as const;

  it("refuses while no space has a Google calendar, whatever the time", () => {
    const refusal = "Events go in spaces with a Google calendar, and none has one yet.";
    expect(whyNotAnEvent([], allDay)).toBe(refusal);
    expect(
      whyNotAnEvent([], { problem: "Pick when it starts and when it ends, or All day." }),
    ).toBe(refusal);
  });

  it("gives the time's problem once a space has a calendar", () => {
    expect(
      whyNotAnEvent([personal], { problem: "Pick when it starts and when it ends, or All day." }),
    ).toBe("Pick when it starts and when it ends, or All day.");
  });

  it("lets a task with a valid time become an event in a space with a calendar", () => {
    expect(whyNotAnEvent([personal], allDay)).toBeNull();
  });
});
