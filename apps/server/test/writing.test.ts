import { reset } from "cloudflare:test";
import { newId, onToday, parseRepeat, repeatOn } from "@foyer/shared";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clock } from "../../client/src/household/clock";
import { madeUpChanges } from "../../client/src/made-up/made-up-changes";
import type { On } from "../../client/src/writing/editor";
import { itemCreate, lineCreate } from "./device";
import { closeApps, OpenApp, type SignedIn, signIn } from "./open-app";
import { linkTo, OpenEditor } from "./open-editor";

let alex: SignedIn;
let sam: SignedIn;
let phone: OpenApp;
let laptop: OpenApp;
let home: string;

beforeEach(async () => {
  alex = await signIn("member@example.com");
  sam = await signIn("housemate@example.com");
  [phone, laptop] = await Promise.all([OpenApp.open(alex), OpenApp.open(sam)]);
  home = phone.makeSpace("Home");
});

afterEach(async () => {
  vi.restoreAllMocks();
  await closeApps();
  await reset();
});

async function pageWith(...rows: string[]): Promise<OpenEditor> {
  return OpenEditor.on(phone, home, rows);
}

async function samePageOnLaptop(rows: string[]): Promise<OpenEditor> {
  await laptop.shows(({ rows: { item } }) => expect(item.has(home)).toBe(true));
  const page = new OpenEditor(laptop, home);
  await page.shows(laptop, rows);
  return page;
}

describe("Return", () => {
  it("starts a row like the one it's in, and text on an empty one", async () => {
    const page = await pageWith("[ ] Milk");
    page.tap("Milk");
    page.press("Enter");
    page.type("Bread");
    page.press("Enter");
    expect(page.page).toEqual(["[ ] Milk", "[ ] Bread", "[ ] "]);
    page.press("Enter");
    page.type("The bakery shuts at two");
    expect(page.page).toEqual(["[ ] Milk", "[ ] Bread", "The bakery shuts at two"]);
  });

  it("parts the words at the caret, and Backspace joins them again", async () => {
    const page = await pageWith("Milk and bread");
    page.tap("Milk", " bread");
    page.press("Enter");
    expect(page.page).toEqual(["Milk and", " bread"]);
    expect(page.writing).toBe("| bread");
    page.press("Backspace");
    expect(page.page).toEqual(["Milk and bread"]);
    expect(page.writing).toBe("Milk and| bread");
  });
});

describe("the button that adds", () => {
  it("adds to the page someone is on, and says so where it can't", async () => {
    const page = await pageWith("Milk");
    page.editor.addTo(home);
    page.type("Bread");
    expect(page.page).toEqual(["Milk", "Bread"]);
    page.editor.addTo("budget");
    expect(page.said).toBe("Adding things here isn’t built yet");
  });
});

describe("leaving a row", () => {
  it("is when it's no longer one just added", async () => {
    const page = await pageWith("Milk");
    page.add();
    page.type("Bread");
    const { id = "" } = page.editor.on.get() ?? {};
    expect(page.editor.isAdded(id)).toBe(true);
    page.tap("Milk");
    expect(page.editor.isAdded(id)).toBe(false);
  });

  it("drops a new one with nothing in it", async () => {
    const page = await pageWith("Milk");
    page.add();
    expect(page.page).toHaveLength(2);
    page.editor.stop();
    expect(page.page).toEqual(["Milk"]);
    await phone.sent();
    expect(phone.words(home)).toEqual(["Milk"]);
  });

  it("keeps what was typed, for the whole household", async () => {
    const page = await pageWith("Milk");
    page.add();
    page.type("Bread");
    page.editor.stop();
    await (await samePageOnLaptop(["Milk", "Bread"])).shows(laptop, ["Milk", "Bread"]);
  });
});

describe("what a line starts with", () => {
  it("becomes the kind the list of kinds is asked for", async () => {
    const page = await pageWith("Milk");
    page.tap("Milk");
    page.press("Enter");
    page.type("/head");
    expect(page.editor.slash.get()?.choices.map(({ name }) => name)).toContain("Heading");
    page.press("Enter");
    page.type("Bakery");
    expect(page.page).toEqual(["Milk", "# Bakery"]);
  });

  it("becomes what the arrows chose on the list", async () => {
    const page = await pageWith("Milk");
    page.tap("Milk");
    page.press("Enter");
    page.type("/");
    const { choices = [] } = page.editor.slash.get() ?? {};
    page.press("ArrowDown", "ArrowRight", "ArrowDown", "ArrowLeft");
    const lit = choices[page.editor.slash.get()?.lit ?? -1];
    expect(lit?.name).toBe("Bullets");
    page.press("Enter");
    page.type("Bread");
    expect(page.page).toEqual(["Milk", "- Bread"]);
  });

  it("stays as it was typed after Escape", async () => {
    const page = await pageWith("Milk");
    page.tap("Milk");
    page.press("Enter");
    page.type("/task");
    page.press("Escape");
    expect(page.editor.slash.get()).toBeNull();
    expect(page.page).toEqual(["Milk", "/task"]);
  });
});

describe("a task inside another", () => {
  it("goes in and out by the toolbar, and shows in the one it's in", async () => {
    const page = await pageWith("[ ] Shop", "[ ] Milk");
    page.tap("Milk");
    expect(page.editor.placesFor(page.editor.on.get())).toEqual({ inside: true, out: false });
    page.editor.putInside();
    expect(page.page).toEqual(["[ ] Shop", "  [ ] Milk"]);
    expect(page.editor.placesFor(page.editor.on.get())).toEqual({ inside: false, out: true });
    page.editor.takeOut();
    expect(page.page).toEqual(["[ ] Shop", "[ ] Milk"]);
  });
});

describe("words and items", () => {
  it("make text an item with its first sentence as its name when it gets a date", async () => {
    const page = await pageWith("Call the bank. Ask about the card.");
    page.tap("Call the bank");
    page.editor.openPanel("date");
    expect(page.page).toEqual(["[] Call the bank."]);
    const item = page.editor.item();
    expect(item?.when?.starts).toBe("2026-12-22");
    expect(phone.words(item?.id ?? "")).toEqual(["Ask about the card."]);
  });

  it("make an item text again once it's not a task and holds nothing", async () => {
    const page = await pageWith("[ ] Milk");
    page.tap("Milk");
    page.editor.makeTask(false);
    expect(page.page).toEqual(["Milk"]);
    page.type(" and bread");
    page.editor.stop();
    await samePageOnLaptop(["Milk and bread"]);
  });

  it("keep a link's name out of what's typed around it", async () => {
    const page = await pageWith("[ ] Milk");
    const milk = page.household.view.get().rowsIn(home)[0]?.id ?? "";
    phone.make(lineCreate(newId(), home, `Buy ${linkTo(milk)} soon`, { position: "z" }));
    page.tap("Buy");
    expect(page.writing).toContain("Buy Milk soon");
    page.type("!");
    page.editor.stop();
    expect(phone.words(home)[1]).toBe(`Buy ${linkTo(milk)} soon!`);
  });
});

describe("linking", () => {
  const choices = (page: OpenEditor) => page.editor.linking.get()?.choices.map(({ name }) => name);

  it("finds things by name after an @, and Return puts the first one there", async () => {
    const page = await pageWith("[ ] Milk", "[ ] Oat milk", "Buy");
    const [, oat = ""] = page.ids();
    page.tap("Buy");
    page.type(" @oa");
    expect(choices(page)).toEqual(["Oat milk"]);
    page.press("Enter");
    page.type("today");
    expect(page.writing).toBe("Buy Oat milk today|");
    page.editor.stop();
    expect(phone.words(home)[2]).toBe(`Buy ${linkTo(oat)} today`);
  });

  it("takes the one the arrows chose, and undoing gives back what was typed", async () => {
    const page = await pageWith("[ ] Milk", "[ ] Oat milk", "Buy");
    page.tap("Buy");
    page.type(" @milk");
    expect(choices(page)).toEqual(["Oat milk", "Milk"]);
    page.press("ArrowDown", "Enter");
    expect(page.writing).toBe("Buy Milk |");
    page.editor.takeBack();
    expect(page.writing).toBe("Buy @milk|");
  });

  it("stays as it was typed after Escape, and when the caret goes elsewhere", async () => {
    const page = await pageWith("[ ] Milk", "Buy");
    page.tap("Buy");
    page.type(" @mi");
    page.press("Escape");
    page.type("l");
    expect(choices(page)).toBeUndefined();
    page.press("Enter");
    expect(page.page).toEqual(["[ ] Milk", "Buy @mil", ""]);
  });

  it("says it's private or deleted to whoever can't see what it leads to", async () => {
    const present = newId();
    phone.make(itemCreate(present, phone.makeSpace("Presents", false), { title: "Bike" }));
    const page = await pageWith(`Look at ${linkTo(present)}`);
    page.tap("Look");
    expect(page.writing).toBe("Look at Bike|");
    const other = await samePageOnLaptop([`Look at ${linkTo(present)}`]);
    other.tap("Look");
    expect(other.writing).toBe("Look at Private or deleted|");
  });

  it("says the same once what it leads to is deleted, until that's undone", async () => {
    const page = await pageWith("[ ] Milk", "Buy");
    const [milk = ""] = page.ids();
    phone.make(lineCreate(newId(), home, `Look at ${linkTo(milk)}`, { position: "z" }));
    page.editor.moves.delete([milk]);
    page.tap("Look");
    expect(page.writing).toBe("Look at Private or deleted|");
    page.editor.takeBack();
    page.tap("Look");
    expect(page.writing).toBe("Look at Milk|");
  });

  it("starts from the toolbar in place of the chosen words", async () => {
    const page = await pageWith("[ ] Milk", "Buy milk");
    const on = () => page.editor.on.get()?.id ?? "";
    page.tap("Buy");
    page.editor.choose(on(), 4, 8);
    page.editor.link();
    page.press("Enter");
    expect(page.writing).toBe("Buy Milk |");
    page.editor.choose(on(), 0, 3);
    page.editor.link();
    expect(page.said).toBe("Nothing is called “Buy”");
  });

  it("goes in place of a whole task from the toolbar, and undoing gives the task back", async () => {
    const page = await pageWith("[ ] Oat milk", "[ ] Milk");
    const [oat = ""] = page.ids();
    page.tap("Milk");
    page.editor.turnInto("link");
    expect(choices(page)).toEqual(["Oat milk"]);
    page.press("Enter");
    await phone.sent();
    expect(phone.words(home)[1]).toBe(linkTo(oat));
    page.editor.takeBack();
    expect(page.page).toEqual(["[ ] Oat milk", "[ ] Milk"]);
    await phone.sent();
    expect(phone.refused).toEqual([]);
  });
});

describe("opening a line of text", () => {
  it("makes it an item once something is written there", async () => {
    const page = await pageWith("Plan the party. It's in May.");
    page.tap("Plan");
    const opened = page.open();
    expect(phone.words(home)).toEqual(["Plan the party. It's in May."]);
    opened.type("Ask Marta");
    opened.editor.stop();
    expect(page.page).toEqual(["[] Plan the party."]);
    expect(opened.page).toEqual(["It's in May.", "Ask Marta"]);
    await phone.sent();
    expect(phone.refused).toEqual([]);
  });

  it("leaves it as text when nothing is", async () => {
    const page = await pageWith("Plan the party");
    page.tap("Plan");
    const opened = page.open();
    opened.places.goTo([{ id: home, way: "place" }]);
    opened.editor.left(opened.paper);
    await page.shows(phone, ["Plan the party"]);
    await phone.sent();
    expect(phone.words(home)).toEqual(["Plan the party"]);
  });
});

describe("going on inside an item", () => {
  it("types in its first line, or in a new one when it has none", async () => {
    const page = await pageWith("[ ] Dinner", "[ ] Breakfast");
    const [dinner = "", breakfast = ""] = page.ids();
    phone.make(lineCreate(newId(), dinner, "Ask Marta"));
    page.tap("Dinner");
    const first = page.goInto();
    expect(first.writing).toBe("|Ask Marta");

    page.tap("Breakfast");
    const second = page.goInto();
    second.type("Eggs");
    second.editor.stop();
    expect(second.page).toEqual(["Eggs"]);
    expect(page.places.inUse.get()).toBe(breakfast);
  });

  it("makes a line of text an item once something is written there", async () => {
    const page = await pageWith("Plan the party");
    page.tap("Plan");
    const opened = page.goInto();
    opened.type("Ask Marta");
    opened.editor.stop();
    expect(page.page).toEqual(["[] Plan the party"]);
    expect(opened.page).toEqual(["Ask Marta"]);
  });
});

describe("pages side by side", () => {
  it("open from the page whose row it is, and typing stops when someone goes to another", async () => {
    const page = await pageWith("[ ] Dinner", "[ ] Breakfast");
    const [dinner = "", breakfast = ""] = page.ids();
    page.places.fits(2);
    page.places.open(dinner, "row", undefined, home, true);
    page.tap("Breakfast");
    expect(page.writing).toBe("Breakfast|");
    page.places.use(dinner);
    expect(page.writing).toBeNull();

    const { paper } = page;
    page.editor.open({ paper, id: breakfast, parentId: home, isTitle: false });
    expect(page.places.place.get().trail.map(({ id }) => id)).toEqual([home, breakfast]);
  });
});

describe("the arrows between lines", () => {
  it("put the caret in another row, no further than its words, or in the title", async () => {
    const page = await pageWith("Milk and bread", "Eggs");
    const [, eggs = ""] = page.ids();
    page.tap("Milk");
    page.editor.goToRow(page.paper, eggs, 14);
    page.press();
    expect(page.editor.on.get()).toMatchObject({ id: eggs, isTitle: false });
    page.type("!");
    expect(page.page).toEqual(["Milk and bread", "Eggs!"]);
    page.editor.goToRow(page.paper, null, 0);
    expect(page.editor.on.get()).toMatchObject({ id: home, isTitle: true });
  });

  it("skip a row someone else is writing in", async () => {
    const page = await pageWith("Milk", "Eggs");
    const [milk = "", eggs = ""] = page.ids();
    const other = await samePageOnLaptop(["Milk", "Eggs"]);
    other.tap("Eggs");
    await phone.shows(() => expect(page.editor.canWriteRow(eggs)).toBe(false));
    expect(page.editor.canWriteRow(milk)).toBe(true);
    expect(page.editor.canWriteRow(newId())).toBe(false);
  });
});

describe("the toolbar", () => {
  it("opens a panel for something nobody types in, and closes with it", async () => {
    const page = await pageWith("[ ] Dinner");
    page.tap("Dinner");
    const { id, parentId, paper } = page.editor.on.get() as On;
    page.editor.openPanel("date");
    page.editor.closePanel();
    expect(page.editor.on.get()).toMatchObject({ id, panel: null, typing: true });
    page.editor.stop();
    page.editor.openFor({ paper, id, parentId, isTitle: false }, "icon");
    expect(page.editor.on.get()).toMatchObject({ id, panel: "icon", typing: false });
    page.editor.closePanel();
    expect(page.editor.on.get()).toBeNull();
  });

  it("makes the chosen words bold, and plain again", async () => {
    const page = await pageWith("Buy milk soon");
    page.tap("Buy milk");
    const { id = "" } = page.editor.on.get() ?? {};
    page.editor.choose(id, 4, 8);
    page.editor.setStyle("bold");
    expect(page.editor.hasStyle(page.editor.on.get() as On, "bold")).toBe(true);
    page.editor.stop();
    expect(phone.words(home)).toEqual(["Buy **milk** soon"]);

    page.tap("Buy");
    page.editor.choose(id, 4, 8);
    page.editor.setStyle("bold");
    page.editor.stop();
    expect(phone.words(home)).toEqual(["Buy milk soon"]);
  });

  it("turns a row into another kind, keeping its words", async () => {
    const page = await pageWith("Bakery", "Milk");
    page.tap("Bakery");
    page.editor.turn(LineKind.HEADING);
    page.tap("Milk");
    page.editor.turn("task");
    expect(page.page).toEqual(["# Bakery", "[ ] Milk"]);
    page.type(" and bread");
    page.editor.stop();
    await samePageOnLaptop(["# Bakery", "[ ] Milk and bread"]);
  });

  it("makes something repeat, and stops it on the date it's on", async () => {
    const page = await pageWith("Put the bins out");
    page.tap("Put");
    page.editor.openPanel("date");
    page.editor.setRepeat({ rule: repeatOn("weekly", "2026-12-22"), fromTick: false });
    expect(page.editor.item()?.repeat).toContain("FREQ=WEEKLY");
    page.editor.setRepeat(null);
    expect(page.editor.item()).toMatchObject({ repeat: "", when: { starts: "2026-12-22" } });
  });

  it("gives an item an icon, and takes it away", async () => {
    const page = await pageWith("[ ] Dinner");
    page.tap("Dinner");
    page.editor.setIcon("wine");
    await laptop.shows(({ rows }) =>
      expect([...rows.item.values()].map(({ icon }) => icon)).toContain("wine"),
    );
    page.editor.setIcon(null);
    expect(page.editor.item()?.icon).toBe("");
  });
});

describe("two people on one page", () => {
  it("write in rows of their own at once, and both have everything", async () => {
    const mine = await pageWith("Shopping", "Notes");
    const theirs = await samePageOnLaptop(["Shopping", "Notes"]);
    mine.tap("Shopping");
    theirs.tap("Notes");
    for (const [one, other] of [
      [" for us", " by Sam"],
      [" two", "."],
    ] as const) {
      mine.type(one);
      theirs.type(other);
    }
    mine.press("Enter");
    theirs.press("Enter");
    mine.type("Milk");
    theirs.type("Bread");
    mine.editor.stop();
    theirs.editor.stop();
    const all = ["Shopping for us two", "Milk", "Notes by Sam.", "Bread"];
    await mine.shows(phone, all);
    await theirs.shows(laptop, all);
  });

  it("can't write in the same row, and hear who is there", async () => {
    const mine = await pageWith("Shopping");
    const theirs = await samePageOnLaptop(["Shopping"]);
    mine.tap("Shopping");
    mine.type(" list");
    await laptop.shows(({ writers }) => expect(writers.size).toBe(1));
    theirs.tap("Shopping");
    expect(theirs.writing).toBeNull();
    expect(theirs.said).toBe("member is writing here");
    mine.editor.stop();
    await laptop.shows(({ writers }) => expect(writers.size).toBe(0));
    theirs.tap("Shopping");
    expect(theirs.writing).toBe("Shopping list|");
  });

  it("keep the caret in its row when the other one adds above it", async () => {
    const mine = await pageWith("Shopping", "Notes");
    const theirs = await samePageOnLaptop(["Shopping", "Notes"]);
    mine.tap("Notes");
    theirs.tap("Shopping");
    theirs.press("Enter");
    theirs.type("Milk");
    await mine.shows(phone, ["Shopping", "Milk", "Notes"]);
    mine.type(" for later");
    expect(mine.writing).toBe("Notes for later|");
  });
});

describe("dates", () => {
  const onDay = (day: string) => ({ starts: day, ends: "", timeZone: "" });

  it("move one date of something that repeats, until asked to move them all", async () => {
    const page = await pageWith("[ ] Bins");
    page.tap("Bins");
    page.editor.setWhen(onDay("2026-12-22"));
    page.editor.setRepeat({ rule: repeatOn("weekly", "2026-12-22"), fromTick: false });
    const starts = () => page.editor.item()?.when?.starts;
    page.editor.setWhen(onDay("2026-12-24"));
    expect(page.said).toBe("“Bins” is on Thu 24 Dec, just this once");
    expect(starts()).toBe("2026-12-22");
    page.takeOffer();
    expect(starts()).toBe("2026-12-24");
    await phone.sent();
    expect(phone.refused).toEqual([]);
  });

  it.each([
    ["FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270322", false],
    ["FREQ=MONTHLY;BYDAY=4TU;COUNT=10", false],
    ["FREQ=DAILY;INTERVAL=3", true],
  ])(
    "repeat by a rule someone put together, which the others get: %s",
    async (repeat, fromTick) => {
      const page = await pageWith("[ ] Bins");
      page.tap("Bins");
      const rule = parseRepeat(repeat);
      if (rule) page.editor.setRepeat({ rule, fromTick });
      await laptop.shows(({ rows }) =>
        expect([...rows.item.values()]).toContainEqual(
          expect.objectContaining({
            title: "Bins",
            repeat,
            repeatFrom: fromTick ? RepeatFrom.TICK : RepeatFrom.SCHEDULE,
          }),
        ),
      );
    },
  );

  it("go back to a day's page with how often they repeat", async () => {
    const page = OpenEditor.onDay(phone, "2026-12-22");
    page.add();
    page.type("Bins");
    page.editor.setRepeat({ rule: repeatOn("weekly", "2026-12-22"), fromTick: false });
    const { id = "" } = page.editor.item() ?? {};
    page.editor.stop();
    const { paper } = page;
    page.editor.goTo({ paper, id, parentId: paper.id, isTitle: false }, 4);
    page.editor.setWhen(null);
    page.editor.stop();
    expect(page.said).toBe("“Bins” is in Inbox, without a date");
    page.takeOffer();
    await phone.sent();
    expect(phone.refused).toEqual([]);
    expect(phone.state.rows.item.get(id)).toMatchObject({
      repeat: "FREQ=WEEKLY;BYDAY=TU",
      when: { starts: "2026-12-22" },
    });
  });

  it("are asked for with a key, but not for a space", async () => {
    const page = await pageWith("Bank");
    page.tap("Bank");
    page.editor.giveDate();
    expect(page.editor.on.get()?.panel).toBe("date");
    page.editor.goToRow(page.paper, null, 0);
    page.editor.giveDate();
    expect(page.editor.on.get()?.panel).toBeNull();
  });

  it("make text an item, which stays one once it has no date but more in it", async () => {
    const page = await pageWith("Bank. Ask about the card.");
    page.tap("Bank");
    page.editor.openPanel("date");
    page.editor.setWhen(null);
    page.editor.stop();
    expect(page.page).toEqual(["[] Bank."]);
  });
});

describe("the space of an item", () => {
  it("can change from the toolbar, which says who sees it there, and be undone", async () => {
    const plans = phone.makeSpace("Plans", false);
    const page = await pageWith("[ ] Milk", "[ ] Bread");
    page.tap("Milk");
    page.editor.moveTo(plans);
    expect(page.page).toEqual(["[ ] Bread"]);
    expect(page.said).toBe("“Milk” is in Plans, which only you see");
    page.takeOffer();
    expect(page.page).toEqual(["[ ] Milk", "[ ] Bread"]);
  });
});

describe("taking back", () => {
  it("undoes what was typed, one stretch at a time, with the caret back where it was", async () => {
    const page = await pageWith("Milk", "Bread");
    page.tap("Milk");
    page.type(" and eggs");
    page.wait(1_500);
    page.type(", six");
    page.editor.takeBack();
    expect(page.writing).toBe("Milk and eggs|");
    page.editor.takeBack();
    expect(page.writing).toBe("Milk|");
    page.editor.stop();
    await page.shows(phone, ["Milk", "Bread"]);
  });

  it("joins again a line that Return split", async () => {
    const page = await pageWith("Milk and bread");
    page.tap("Milk", " and");
    page.press("Enter");
    expect(page.page).toEqual(["Milk", " and bread"]);
    page.editor.takeBack();
    expect(page.page).toEqual(["Milk and bread"]);
    expect(page.writing).toBe("Milk| and bread");
  });

  it("parts again two lines that Backspace joined", async () => {
    const page = await pageWith("Milk", "Bread");
    page.tap("Bread", "Bread");
    page.press("Backspace");
    expect(page.page).toEqual(["MilkBread"]);
    page.editor.takeBack();
    expect(page.page).toEqual(["Milk", "Bread"]);
  });

  it("makes a new kind what it was, with what was typed for it", async () => {
    const page = await pageWith("Milk");
    page.tap("Milk", "Milk");
    page.type("- ");
    expect(page.page).toEqual(["- Milk"]);
    page.editor.takeBack();
    expect(page.writing).toBe("- |Milk");
    page.editor.takeBack();
    expect(page.writing).toBe("|Milk");
  });

  it("brings back a line that went away because its words were erased", async () => {
    const page = await pageWith("Eggs", "Milk");
    page.tap("Eggs");
    page.press(...Array(4).fill("Backspace"));
    page.editor.stop();
    expect(page.page).toEqual(["Milk"]);
    page.editor.takeBack();
    expect(page.page).toEqual(["Eggs", "Milk"]);
  });

  it("undoes all that was pasted at once", async () => {
    const page = await pageWith("Buy: ");
    page.tap("Buy");
    page.paste("milk\nbread\nbutter");
    page.editor.takeBack();
    expect(page.page).toEqual(["Buy: "]);
  });

  it("leaves what someone else changed since, and says so", async () => {
    const mine = await pageWith("Milk");
    mine.tap("Milk");
    mine.type(", oat");
    mine.editor.stop();
    const theirs = await samePageOnLaptop(["Milk, oat"]);
    await laptop.shows(({ writers }) => expect(writers.size).toBe(0));
    theirs.tap("Milk");
    theirs.type(", two");
    theirs.editor.stop();
    await mine.shows(phone, ["Milk, oat, two"]);
    await phone.shows(({ writers }) => expect(writers.size).toBe(0));
    mine.editor.takeBack();
    expect(mine.said).toBe("It has changed since, so it can’t be undone");
    expect(mine.page).toEqual(["Milk, oat, two"]);
  });

  it("unticks a task, and does nothing once there's nothing left", async () => {
    const page = await pageWith("[ ] Milk");
    const [milk = ""] = page.ids();
    page.editor.tick(milk, "", true);
    expect(phone.state.rows.tick.size).toBe(1);
    page.editor.takeBack();
    expect(phone.state.rows.tick.size).toBe(0);
    page.editor.takeBack();
  });
});

describe("moving rows", () => {
  it("puts one past the row above it, where it's in sight, and back with Undo", async () => {
    const page = await pageWith("Milk", "Bread", "Eggs");
    page.tap("Bread");
    page.editor.step("up");
    expect(page.page).toEqual(["Bread", "Milk", "Eggs"]);
    expect(page.said).toBeNull();
    expect(page.spoken).toBe("“Bread” moved up");
    page.type(" rolls");
    page.editor.takeBack();
    expect(page.page).toEqual(["Bread", "Milk", "Eggs"]);
    page.editor.takeBack();
    expect(page.page).toEqual(["Milk", "Bread", "Eggs"]);
    expect(page.writing).toBe("Bread|");
  });

  it("takes a heading's lines along with it", async () => {
    const page = await pageWith("Milk", "# Trip", "Tickets", "# Later");
    page.tap("Trip");
    page.editor.step("up");
    expect(page.page).toEqual(["# Trip", "Tickets", "Milk", "# Later"]);
    expect(page.said).toBeNull();
    expect(page.spoken).toBe("2 lines moved up");
  });

  it("sends several to a space together, and brings them back in order", async () => {
    const plans = phone.makeSpace("Plans", false);
    const page = await pageWith("[ ] Milk", "Bread", "Eggs");
    const ids = page.ids().slice(0, 2);
    page.editor.moves.send(ids, plans);
    expect(page.page).toEqual(["Eggs"]);
    expect(page.said).toBe("2 lines are in Plans, which only you see");
    page.takeOffer();
    expect(page.page).toEqual(["[ ] Milk", "Bread", "Eggs"]);
  });

  it("puts several inside the item above them, in order, and takes them out", async () => {
    const page = await pageWith("[ ] Shopping", "Milk", "Bread");
    const ids = page.ids().slice(1);
    page.editor.moves.putInside(page.paper, ids);
    expect(page.page).toEqual(["[ ] Shopping", "  Milk", "  Bread"]);
    expect(page.said).toBeNull();
    expect(page.spoken).toBe("2 lines are inside “Shopping”");
    page.editor.moves.takeOut(ids);
    expect(page.page).toEqual(["[ ] Shopping", "Milk", "Bread"]);
    expect(page.said).toBeNull();
    expect(page.spoken).toBe("2 lines are out of “Shopping”");
  });

  it("lands rows where they're dropped, inside an item or between rows", async () => {
    const page = await pageWith("[ ] Shopping", "Milk", "Bread");
    const [shopping = "", milk = "", bread = ""] = page.ids();
    page.editor.moves.land(page.paper, [bread], { parentId: shopping, after: null });
    expect(page.page).toEqual(["[ ] Shopping", "  Bread", "Milk"]);
    expect(page.said).toBeNull();
    expect(page.spoken).toBe("“Bread” is inside “Shopping”");
    page.editor.moves.land(page.paper, [bread], { parentId: page.paper.id, after: milk });
    expect(page.page).toEqual(["[ ] Shopping", "Milk", "Bread"]);
    expect(page.said).toBeNull();
    expect(page.spoken).toBe("“Bread” moved");
  });

  it("changes and says nothing when they're there already", async () => {
    const page = await pageWith("Milk", "Bread");
    const [milk = "", bread = ""] = page.ids();
    const { moves } = page.editor;
    page.quiet();
    expect(moves.land(page.paper, [bread], { parentId: page.paper.id, after: milk })).toBe(false);
    expect(moves.send([milk], page.paper.id)).toBe(false);
    expect(moves.step(page.paper, [milk], "up")).toBe(false);
    expect(moves.putInside(page.paper, [bread])).toBe(false);
    expect(page.said).toBeNull();
  });
});

describe("deleting rows", () => {
  it("offers them back, with everything inside them", async () => {
    const page = await pageWith("[ ] Trip", "Milk", "Bread");
    const [trip = "", milk = ""] = page.ids();
    page.editor.moves.land(page.paper, [milk], { parentId: trip, after: null });
    await phone.sent();
    page.editor.moves.delete([trip, milk]);
    expect(page.page).toEqual(["Bread"]);
    expect(page.said).toBe("“Trip” is deleted");
    await phone.sent();
    page.takeOffer();
    expect(page.page).toEqual(["[ ] Trip", "  Milk", "Bread"]);
    await phone.sent();
    expect(phone.refused).toEqual([]);
    page.editor.moves.delete(page.ids());
    expect(page.said).toBe("2 lines deleted");
  });
});

describe("a page's title", () => {
  it("can't be left empty, and Return in it starts the first line", async () => {
    await pageWith("[ ] Shop");
    const [shop] = [...phone.state.rows.item.values()].filter(({ title }) => title === "Shop");
    const page = new OpenEditor(phone, shop?.id ?? "");
    const title = { paper: page.paper, id: page.paper.id, parentId: "", isTitle: true };
    page.editor.goTo(title, 4);
    page.type("ping");
    page.press("Enter");
    page.type("Milk");
    page.editor.stop();
    expect(page.household.view.get().item(page.paper.id)?.title).toBe("Shopping");
    expect(page.page).toEqual(["Milk"]);
    page.editor.goTo(title, 8);
    page.press(...Array(8).fill("Backspace"));
    page.editor.stop();
    expect(page.household.view.get().item(page.paper.id)?.title).toBe("Shopping");
  });
});

describe("text with more than one line", () => {
  it("becomes one row for each when it's pasted", async () => {
    const page = await pageWith("Buy: ");
    page.tap("Buy");
    page.paste("milk\nbread\n\nbutter");
    page.editor.stop();
    expect(page.page).toEqual(["Buy: milk", "bread", "butter"]);
  });
});

describe("without a connection", () => {
  it("writes new rows but not in words that were there", async () => {
    const page = await pageWith("Milk");
    phone.goOffline();
    page.tap("Milk");
    expect(page.writing).toBeNull();
    page.add();
    page.type("Bread");
    page.press("Enter");
    page.type("Butter");
    page.editor.stop();
    expect(page.page).toEqual(["Milk", "Bread", "Butter"]);
    phone.goOnline();
    await phone.sent();
    await samePageOnLaptop(["Milk", "Bread", "Butter"]);
  });

  it("goes on in the line someone was writing in, and back to it for a moment", async () => {
    const page = await pageWith("Milk", "Eggs");
    page.tap("Milk");
    phone.goOffline();
    page.type(", two");
    page.press("Enter");
    page.type("Bread");
    page.press("Enter", "Backspace");
    page.type(" and butter");
    page.tap("Milk");
    page.type(" litres");
    expect(page.writing).toBe("Milk, two litres|");

    page.tap("Eggs");
    expect(page.said).toContain("offline");
    page.editor.stop();
    phone.goOnline();
    await phone.sent();
    await samePageOnLaptop(["Milk, two litres", "Bread and butter", "Eggs"]);
  });

  it("goes on in a line of its own when someone else changed the line meanwhile", async () => {
    const page = await pageWith("Milk", "Eggs");
    const theirs = await samePageOnLaptop(["Milk", "Eggs"]);
    page.tap("Milk");
    phone.goOffline();
    page.type(", two");
    await laptop.shows(({ writers }) => expect(writers.size).toBe(0));
    theirs.tap("Milk");
    theirs.type(" and cream");
    theirs.editor.stop();
    await laptop.sent();

    phone.goOnline();
    await page.shows(phone, ["Milk and cream", "Milk, two", "Eggs"]);
    expect(page.writing).toBe("Milk, two|");
    page.type(" litres");
    page.editor.stop();
    await theirs.shows(laptop, ["Milk and cream", "Milk, two litres", "Eggs"]);
  });

  it("puts back a title someone cleared as the connection was lost", async () => {
    const page = await pageWith("[ ] Shop");
    page.tap("Shop");
    const shop = page.open();
    const title = { paper: shop.paper, id: shop.paper.id, parentId: home, isTitle: true };
    shop.editor.goTo(title, 4);
    phone.goOffline();
    shop.press(...Array(4).fill("Backspace"));
    shop.editor.stop();
    expect(shop.household.view.get().item(shop.paper.id)?.title).toBe("Shop");
  });
});

describe("deleting", () => {
  it("takes what was inside with it, and can be undone", async () => {
    const page = await pageWith("[ ] Shop");
    const shop = page.household.view.get().rowsIn(home)[0]?.id ?? "";
    phone.make(lineCreate(newId(), shop, "By the station"));
    page.editor.moves.delete([shop]);
    expect(page.page).toEqual([]);
    page.takeOffer();
    await phone.sent();
    expect(page.page).toEqual(["[ ] Shop"]);
    expect(phone.words(shop)).toEqual(["By the station"]);
  });
});

describe("a tick", () => {
  it("shows for both, and comes off again", async () => {
    const mine = await pageWith("[ ] Milk");
    const theirs = await samePageOnLaptop(["[ ] Milk"]);
    const milk = mine.household.view.get().rowsIn(home)[0]?.id ?? "";
    mine.editor.tick(milk, "", true);
    await laptop.shows(({ rows }) => expect([...rows.tick.values()]).toHaveLength(1));
    theirs.editor.tick(milk, "", false);
    await phone.shows(({ rows }) => expect([...rows.tick.values()]).toHaveLength(0));
  });
});

describe("the made-up pages", () => {
  it("are taken in by a household, for everyone in it", async () => {
    const page = new OpenEditor(phone, home);
    const { inbox, budget, habits } = page.household.view.get();
    const places = {
      inboxId: inbox?.id ?? "",
      budgetId: budget?.id ?? null,
      habitsId: habits?.id ?? null,
    };
    for (const changes of madeUpChanges(places, clock.get())) {
      expect(phone.sync.make(...changes)).toBe(true);
    }
    await phone.sent();
    expect(phone.refused).toEqual([]);
    const other = new OpenEditor(laptop, home);
    await laptop.shows(() => {
      const view = other.household.view.get();
      const names = view.spaces.map(({ id }) => view.item(id)?.title);
      expect(names).toEqual(expect.arrayContaining(["Home", "Christmas", "Garden"]));
      expect(onToday(view, clock.get()).length).toBeGreaterThan(3);
      const plan = [...view.rows.item.values()].filter((item) => item.budget);
      expect(plan.length).toBeGreaterThan(10);
      expect(
        [...view.rows.item.values()].filter((item) => item.habit && !item.habit.puzzle),
      ).toEqual([]);
    });
  });
});
