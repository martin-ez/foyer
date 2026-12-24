import { describe, expect, it } from "vitest";
import { PictureShelf } from "../../src/documents/design/picture-shelf";

const bytesEach = 10 * 10 * 4;

describe("PictureShelf", () => {
  it("keeps pictures to look at again, until there's no room for the one used longest ago", () => {
    const shelf = new PictureShelf(2 * bytesEach);
    const [today, inbox, garden] = [picture(), picture(), picture()];
    shelf.keep("today", today);
    shelf.keep("inbox", inbox);
    expect(shelf.look("today")).toBe(today);
    shelf.keep("garden", garden);
    expect(shelf.has("today")).toBe(true);
    expect(shelf.has("inbox")).toBe(false);
    expect(shelf.look("garden")).toBe(garden);
  });

  it("empties a picture it lets go of, so that its memory goes at once", () => {
    const shelf = new PictureShelf(bytesEach);
    const [today, inbox] = [picture(), picture()];
    shelf.keep("today", today);
    shelf.keep("inbox", inbox);
    expect(today).toEqual({ width: 0, height: 0 });
    expect(inbox).toEqual(picture());
  });

  it("keeps the latest picture under a key, and counts one kept again only once", () => {
    const shelf = new PictureShelf(2 * bytesEach);
    const [before, after] = [picture(), picture()];
    shelf.keep("today", before);
    shelf.keep("today", after);
    shelf.keep("today", after);
    expect(shelf.look("today")).toBe(after);
    expect(shelf.hasRoomFor(picture())).toBe(true);
  });

  it("knows whether another fits", () => {
    const shelf = new PictureShelf(bytesEach);
    expect(shelf.hasRoomFor(picture())).toBe(true);
    shelf.keep("today", picture());
    expect(shelf.hasRoomFor(picture())).toBe(false);
  });

  it("gives a picture back as it is, and has room for another then", () => {
    const shelf = new PictureShelf(bytesEach);
    const today = picture();
    shelf.keep("today", today);
    shelf.giveBack(today);
    expect(today).toEqual(picture());
    expect(shelf.look("today")).toBeUndefined();
    expect(shelf.hasRoomFor(picture())).toBe(true);
  });
});

function picture() {
  return { width: 10, height: 10 };
}
