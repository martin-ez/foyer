import { newId } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../src/frame/messages";
import { followPages } from "../src/household/follow-pages";
import { Paper } from "../src/writing/paper";
import { PretendDevice } from "./pretend-device";

const pause = 2_000;
const doc = newId();
const shapes = [
  ["a bullet", "Garden", LineKind.BULLET],
  ["a line of several sentences", "Garden. Then the shed", LineKind.TEXT],
] as const;

let device: PretendDevice;
let paper: Paper;
let stop: () => void;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  device.places.goTo([{ id: device.home, way: "place" }]);
  paper = new Paper(device.home, device.home);
  device.editor.shown(paper);
  stop = followPages(device.household, device.places, device.opened);
});
afterEach(async () => {
  stop();
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

function makeLine(text: string, kind: LineKind = LineKind.TEXT) {
  const place = { spaceId: device.home, parentId: device.home, position: "a1" };
  device.send({ case: "line", value: { id: doc, text, kind, ...place } });
}

function openPage(): Paper {
  device.editor.open({ paper, id: doc, parentId: device.home, isTitle: false });
  const page = new Paper(doc, doc);
  device.editor.shown(page);
  return page;
}

function closePage(page: Paper) {
  device.places.goTo([{ id: device.home, way: "place" }]);
  device.editor.left(page);
  vi.advanceTimersByTime(pause);
}

function write(words: string) {
  device.type(words);
  vi.advanceTimersByTime(pause);
}

function erase() {
  device.editor.type(device.editor.on.get()?.id ?? "", "", 0);
  vi.advanceTimersByTime(pause);
}

const wordsIn = (id: string) =>
  device.view.rowsIn(id).map((row) => (row.is === "item" ? row.item.title : row.line.text));

describe("typing in a line that's open as a page", () => {
  it("keeps what's typed in the line after the page closes", () => {
    makeLine("Garden");
    const page = openPage();
    device.tap(paper, doc);
    closePage(page);

    write(" plan");
    device.editor.stop();

    expect(device.line(doc)?.text).toBe("Garden plan");
  });

  it("goes on in all of the line, which had only its first sentence as the name", () => {
    makeLine("Garden. Then the shed");
    const page = openPage();
    device.tap(paper, doc);
    closePage(page);

    expect(device.editor.on.get()).toMatchObject({ text: "Garden. Then the shed", from: 7 });
    write(" Plan.");
    device.editor.stop();

    expect(device.line(doc)?.text).toBe("Garden. Plan. Then the shed");
  });

  it("keeps the name typed after an icon was picked", () => {
    makeLine("Garden");
    const page = openPage();
    device.editor.goTo({ paper: page, id: doc, parentId: device.home, isTitle: true }, 6);
    device.editor.openPanel("icon");
    device.editor.setIcon("flower-2");
    device.editor.closePanel();

    write(" plan");
    device.editor.stop();

    expect(device.found(doc)).toMatchObject({ title: "Garden plan", icon: "flower-2" });
  });
});

describe.each(shapes)("%s that was opened as a page and written in", (_, text, kind) => {
  let page: Paper;

  beforeEach(() => {
    makeLine(text, kind);
    page = openPage();
    write("Dig");
  });

  const isTheLineItWas = () => {
    expect(device.found(doc)).toBeUndefined();
    expect(device.line(doc)).toMatchObject({ text, kind });
    expect(wordsIn(device.home)).toEqual([text]);
    expect(messages.shown.get()).toBeNull();
  };

  it("stays a page while something they wrote is in it", () => {
    closePage(page);

    expect(device.found(doc)).toBeDefined();
    expect(wordsIn(doc)).toContain("Dig");
  });

  it("is the line it was once they take back what they wrote and close it", () => {
    device.editor.takeBack();
    closePage(page);

    isTheLineItWas();
  });

  it("is the line it was once they take it back after typing there", () => {
    device.editor.stop();
    device.editor.takeBack();
    closePage(page);

    isTheLineItWas();
  });

  it("is the line it was once they erase what they wrote and close it", () => {
    erase();
    closePage(page);

    isTheLineItWas();
  });

  it("is the line it was once they leave it, when they went on in it as the page closed", () => {
    device.editor.takeBack();
    device.tap(paper, doc);
    closePage(page);
    device.editor.stop();

    isTheLineItWas();
  });

  it("is a page again with what they erased, once they take that back", () => {
    erase();
    closePage(page);

    device.editor.takeBack();

    expect(device.found(doc)?.title).toMatch(/^Garden/);
    expect(wordsIn(doc)).toContain("Dig");
    device.editor.takeBack();
    isTheLineItWas();
  });

  it("stays a page once someone else wrote in it too", () => {
    const place = { spaceId: device.home, parentId: doc, position: "z" };
    device.send({
      case: "line",
      value: { id: newId(), text: "Sow", kind: LineKind.TEXT, ...place },
    });

    device.editor.takeBack();
    closePage(page);

    expect(device.found(doc)).toBeDefined();
    expect(wordsIn(doc)).toContain("Sow");
  });
});
