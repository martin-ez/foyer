import { reset } from "cloudflare:test";
import { newId } from "@foyer/shared/documents";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
  await closeApps();
  await reset();
});

/** The page of the space on the phone, with these rows in it: text, or a task for "[ ] …". */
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

/** The same page as the other member has it open. */
async function samePage(rows: string[]): Promise<OpenEditor> {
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
    await (await samePage(["Milk", "Bread"])).shows(laptop, ["Milk", "Bread"]);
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
    page.editor.putInside();
    expect(page.page).toEqual(["[ ] Shop", "  [ ] Milk"]);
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
    await samePage(["Milk and bread"]);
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

describe("two people on one page", () => {
  it("write in rows of their own at once, and both have everything", async () => {
    const mine = await pageWith("Shopping", "Notes");
    const theirs = await samePage(["Shopping", "Notes"]);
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
    const theirs = await samePage(["Shopping"]);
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
    const theirs = await samePage(["Shopping", "Notes"]);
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
    await samePage(["Milk", "Bread", "Butter"]);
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
    const theirs = await samePage(["[ ] Milk"]);
    const milk = mine.household.view.get().rowsIn(home)[0]?.id ?? "";
    mine.editor.tick(milk, "", true);
    await laptop.shows(({ rows }) => expect([...rows.tick.values()]).toHaveLength(1));
    theirs.editor.tick(milk, "", false);
    await phone.shows(({ rows }) => expect([...rows.tick.values()]).toHaveLength(0));
  });
});
