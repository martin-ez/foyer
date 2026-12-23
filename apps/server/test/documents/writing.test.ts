import { reset } from "cloudflare:test";
import { newId } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { question } from "../../../client/src/documents/frame/questions";
import { clock } from "../../../client/src/documents/household/clock";
import { onToday } from "../../../client/src/documents/household/today";
import { madeUpChanges } from "../../../client/src/documents/made-up/made-up-changes";
import type { On } from "../../../client/src/documents/writing/editor";
import { itemCreate, lineCreate } from "./device";
import { closeApps, OpenApp, type SignedIn, signIn } from "./open-app";
import { linkTo, OpenEditor } from "./open-editor";
import { drawAs } from "./stored-ink";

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
  await closeApps();
  await reset();
});

async function pageWith(...rows: string[]): Promise<OpenEditor> {
  for (const [index, row] of rows.entries()) {
    const position = String.fromCharCode(97 + index);
    const task = row.match(/^\[ \] (.*)$/)?.[1];
    phone.make(
      task === undefined
        ? lineCreate(newId(), home, row, { position })
        : itemCreate(newId(), home, { position, title: task, task: true }),
    );
  }
  await phone.sent();
  return new OpenEditor(phone, home);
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
    page.editor.addTo("calendar");
    expect(page.said).toBe("Adding things here isn’t built yet");
  });
});

describe("leaving a row", () => {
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
    page.press("ArrowDown", "ArrowRight");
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
    page.editor.setRepeat("weekly");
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
    page.editor.setRepeat("weekly");
    const starts = () => page.editor.item()?.when?.starts;
    page.editor.setWhen(onDay("2026-12-24"));
    expect(page.said).toBe("“Bins” is now Thu 24 Dec, just this once");
    expect(starts()).toBe("2026-12-22");
    page.takeOffer();
    expect(starts()).toBe("2026-12-24");
    await phone.sent();
    expect(phone.refused).toEqual([]);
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
});

describe("deleting", () => {
  it("takes what was inside with it, and can be undone", async () => {
    const page = await pageWith("[ ] Shop");
    const shop = page.household.view.get().rowsIn(home)[0]?.id ?? "";
    phone.make(lineCreate(newId(), shop, "By the station"));
    page.editor.delete(shop);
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

describe("deleting something with handwriting in it", () => {
  it("asks first, and only then deletes it", async () => {
    const page = await pageWith("[ ] Beds");
    const beds = page.household.view.get().rowsIn(home)[0]?.id ?? "";
    await drawAs(alex.memberId, home, beds);
    phone.goOffline();
    phone.goOnline();
    await phone.shows(() => expect(page.household.view.get().hasInk(beds)).toBe(true));

    page.editor.delete(beds);
    expect(question.get()?.title).toBe("Delete “Beds”?");
    expect(page.page).toEqual(["[ ] Beds"]);
    question.get()?.go.onPress();
    expect(page.page).toEqual([]);
    question.set(null);
  });
});

describe("the made-up pages", () => {
  it("are taken in by a household, for everyone in it", async () => {
    const page = new OpenEditor(phone, home);
    const { inbox, budget } = page.household.view.get();
    const places = { inboxId: inbox?.id ?? "", budgetId: budget?.id ?? null };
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
      expect(onToday(view, clock.get(), 0).length).toBeGreaterThan(3);
      const plan = [...view.rows.item.values()].filter((item) => item.budget);
      expect(plan.length).toBeGreaterThan(10);
    });
  });
});
