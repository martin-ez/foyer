import { reset } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeApps, OpenApp, type SignedIn, signIn } from "./open-app";
import { OpenEditor } from "./open-editor";

let alex: SignedIn;
let phone: OpenApp;
let home: string;

beforeEach(async () => {
  alex = await signIn("member@example.com");
  phone = await OpenApp.open(alex);
  home = phone.makeSpace("Home");
});

afterEach(async () => {
  vi.restoreAllMocks();
  await closeApps();
  await reset();
});

const pageWith = (...rows: string[]) => OpenEditor.on(phone, home, rows);

describe("adding pictures", () => {
  it("puts one in place of an empty line, with the caret in its caption", async () => {
    const page = await pageWith("The garden", "The wall");
    page.tap("The garden");
    page.press("Enter");
    await page.addPictures("bed.jpg");
    expect(page.page).toEqual(["The garden", "(picture) ", "The wall"]);
    page.type("The bed in June");
    expect(page.page).toEqual(["The garden", "(picture) The bed in June", "The wall"]);
  });

  it("puts several after a line with words, in order, and typing goes on there", async () => {
    const page = await pageWith("The garden", "The wall");
    page.tap("The garden");
    await page.addPictures("bed.jpg", "pots.jpg");
    expect(page.page).toEqual(["The garden", "(picture) ", "(picture) ", "The wall"]);
    expect(page.writing).toBe("The garden|");
  });

  it("puts several in place of an empty line, and stops typing", async () => {
    const page = await pageWith("The garden");
    page.add();
    await page.addPictures("bed.jpg", "pots.jpg");
    expect(page.page).toEqual(["The garden", "(picture) ", "(picture) "]);
    expect(page.writing).toBeNull();
  });

  it("starts from the list of kinds, with what the device's own dialog picks", async () => {
    const page = await pageWith("The garden");
    page.tap("The garden");
    page.press("Enter");
    page.type("/pic");
    page.press("Enter");
    await phone.shows(() => expect(page.page).toEqual(["The garden", "(picture) "]));
  });

  it("adds those it can, and says which it can't", async () => {
    const page = await pageWith("The garden");
    page.tap("The garden");
    await page.addPictures("bed.jpg", "notes.txt", "pots.jpg");
    expect(page.page).toEqual(["The garden", "(picture) ", "(picture) "]);
    expect(page.said).toBe("“notes.txt” can’t be added. It’s too big, or not a picture");

    page.tap("The garden");
    await page.addPictures("one.txt", "two.txt", "three.txt");
    expect(page.said).toBe(
      "“one.txt” and 2 others can’t be added. They’re too big, or not pictures",
    );
  });

  it("says which are still in iCloud, apart from those it can never add", async () => {
    const page = await pageWith("The garden");
    page.tap("The garden");
    await page.addPictures("bed.jpg", "beach.icloud");
    expect(page.page).toEqual(["The garden", "(picture) "]);
    expect(page.said).toBe(
      "“beach.icloud” can’t be added now, because it’s still in iCloud. Try again once you’re online",
    );

    page.tap("The garden");
    await page.addPictures("beach.icloud", "notes.txt", "wall.icloud");
    expect(page.said).toBe(
      "“notes.txt” can’t be added. It’s too big, or not a picture. “beach.icloud” and “wall.icloud” can’t be added now, because they’re still in iCloud. Try again once you’re online",
    );
  });

  it("takes back all that were added at once, and sends none of them", async () => {
    const page = await pageWith("The garden");
    phone.goOffline();
    page.add();
    await page.addPictures("bed.jpg", "pots.jpg");
    expect(phone.state.pictures.size).toBe(2);
    page.editor.takeBack();
    expect(page.page).toEqual(["The garden"]);
    phone.goOnline();
    await phone.sent();
    expect(phone.state.pictures.size).toBe(0);
  });

  it("works without a connection, and the household gets them later", async () => {
    const page = await pageWith("The garden");
    phone.goOffline();
    page.add();
    await page.addPictures("bed.jpg");
    page.type("The bed");
    expect([...phone.state.pictures.values()]).toEqual(["waiting"]);

    phone.goOnline();
    page.editor.stop();
    await phone.sent();
    const laptop = await OpenApp.open(alex);
    expect(new OpenEditor(laptop, home).page).toEqual(["The garden", "(picture) The bed"]);
  });
});

describe("a picture's caption", () => {
  it("starts a line of text with Return, with what's after the caret", async () => {
    const page = await pageWith("The garden");
    page.add();
    await page.addPictures("bed.jpg");
    page.type("The bed. Dig it over");
    page.editor.stop();
    page.tap("The bed", "Dig");
    page.press("Enter");
    expect(page.page).toEqual(["The garden", "(picture) The bed. ", "Dig it over"]);
  });

  it("keeps its picture whatever is erased", async () => {
    const page = await pageWith("The garden");
    page.add();
    await page.addPictures("bed.jpg");
    page.type("A");
    page.press("Backspace", "Backspace");
    page.editor.stop();
    expect(page.page).toEqual(["The garden", "(picture) "]);
  });
});

describe("an opened picture", () => {
  const opened = (page: OpenEditor) => {
    const at = page.editor.pictures.opened.get();
    return at && page.ids().indexOf(at.id);
  };

  async function pageWithPictures(): Promise<OpenEditor> {
    const page = await pageWith("The garden", "The wall");
    page.tap("The garden");
    await page.addPictures("bed.jpg");
    page.tap("The wall");
    await page.addPictures("wall.jpg");
    const [, id = ""] = page.ids();
    page.editor.pictures.open({ paper: page.paper, id, parentId: home, isTitle: false });
    return page;
  }

  it("turns to the others in its document, and stops at the last", async () => {
    const page = await pageWithPictures();
    const { pictures } = page.editor;
    expect(opened(page)).toBe(1);
    pictures.turn(1);
    expect(opened(page)).toBe(3);
    pictures.turn(1);
    expect(opened(page)).toBe(3);
    pictures.turn(-1);
    expect(opened(page)).toBe(1);
  });

  it("goes back to the page to write its caption", async () => {
    const page = await pageWithPictures();
    page.editor.pictures.writeCaption();
    page.type("The bed");
    expect(opened(page)).toBeNull();
    expect(page.page).toEqual(["The garden", "(picture) The bed", "The wall", "(picture) "]);
  });

  it("closes when it's deleted, which can be undone", async () => {
    const page = await pageWithPictures();
    page.editor.pictures.delete();
    expect(opened(page)).toBeNull();
    expect(page.said).toBe("The picture is deleted");
    expect(page.page).toEqual(["The garden", "The wall", "(picture) "]);
    page.takeOffer();
    expect(page.page).toEqual(["The garden", "(picture) ", "The wall", "(picture) "]);
  });

  it("closes when someone else deletes it", async () => {
    const page = await pageWithPictures();
    await phone.sent();
    const laptop = await OpenApp.open(alex);
    const [, id = ""] = page.ids();
    new OpenEditor(laptop, home).editor.moves.delete([id]);
    await phone.shows(() => expect(opened(page)).toBeNull());
  });
});
