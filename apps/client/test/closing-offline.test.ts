import { newId } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../src/frame/messages";
import type { At } from "../src/writing/editor";
import { Paper } from "../src/writing/paper";
import { PretendDevice, today } from "./pretend-device";

const [line, shed] = [newId(), newId()];

let device: PretendDevice;
let paper: Paper;
let page: Paper;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  const place = { spaceId: device.home, parentId: device.home };
  const words = { text: "Rake", kind: LineKind.TEXT };
  device.send(
    { case: "line", value: { id: line, ...place, position: "a1", ...words } },
    { case: "item", value: { id: shed, ...place, position: "a2", title: "Shed" } },
  );
  device.places.goTo([
    { id: device.home, way: "place" },
    { id: shed, way: "row" },
  ]);
  paper = new Paper(device.home, device.home);
  page = new Paper(shed, shed);
  device.editor.shown(paper);
  device.editor.shown(page);
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const on = () => device.editor.on.get();
const wordsOf = (id: string) => device.found(id)?.title ?? device.line(id)?.text;

const places: [string, () => At][] = [
  ["a line", () => ({ paper, id: line, parentId: device.home, isTitle: false })],
  ["an item's title", () => ({ paper: page, id: shed, parentId: device.home, isTitle: true })],
  ["a space's name", () => ({ paper, id: device.home, parentId: "", isTitle: true })],
];

describe.each(places)("%s someone types in as the connection is lost", (_, at) => {
  const start = () => {
    const { length } = wordsOf(at().id) ?? "";
    device.editor.goTo(at(), length);
    device.type(" one");
    device.drop();
    device.type(" two");
  };

  it("is left once it closes, with what was typed until then", () => {
    const before = wordsOf(at().id);
    start();
    vi.advanceTimersByTime(9_000);
    expect(on()).toMatchObject({ id: at().id, typing: true });

    vi.advanceTimersByTime(2_000);

    expect(on()).toBeNull();
    expect(wordsOf(at().id)).toBe(`${before} one two`);
    expect(messages.shown.get()).toBeNull();
  });

  it("goes on when the connection is back before it closes", () => {
    start();
    vi.advanceTimersByTime(5_000);
    device.connect();
    vi.advanceTimersByTime(20_000);

    expect(on()).toMatchObject({ id: at().id, typing: true });
  });

  it("is left with a panel open from it too", () => {
    start();
    device.editor.openPanel("icon");
    vi.advanceTimersByTime(11_000);

    expect(on()).toBeNull();
  });
});

describe("a title someone erases as the connection is lost", () => {
  const erase = () => {
    device.editor.goTo({ paper: page, id: shed, parentId: device.home, isTitle: true }, 4);
    device.drop();
    device.editor.type(shed, "", 0);
  };

  it.each([
    ["just before it closes", 9_500],
    ["long before it closes", 1_000],
  ])("has its name back when they erased it %s", (_, after) => {
    device.editor.goTo({ paper: page, id: shed, parentId: device.home, isTitle: true }, 4);
    device.drop();
    vi.advanceTimersByTime(after);
    device.editor.type(shed, "", 0);
    vi.advanceTimersByTime(10_000);

    expect(on()).toBeNull();
    expect(wordsOf(shed)).toBe("Shed");
    expect(messages.shown.get()).toBeNull();
  });

  it("has its name back when they leave it before it closes", () => {
    erase();
    vi.advanceTimersByTime(3_000);
    device.editor.stop();

    expect(wordsOf(shed)).toBe("Shed");
  });

  it("keeps its name once they take back what they did", () => {
    erase();
    vi.advanceTimersByTime(11_000);
    device.connect();
    while (device.editor.canTakeBack.get()) device.editor.takeBack();
    device.editor.stop();

    expect(wordsOf(shed)).toBe("Shed");
    expect(messages.shown.get()).toBeNull();
  });
});

describe("the title of a line that was only just opened as a page", () => {
  let opened: Paper;

  beforeEach(() => {
    device.editor.open({ paper, id: line, parentId: device.home, isTitle: false });
    opened = new Paper(line, line);
    device.editor.shown(opened);
    device.editor.goTo({ paper: opened, id: line, parentId: device.home, isTitle: true }, 4);
  });

  it("stays open for as long as anything else they write in", () => {
    const { waiting } = device;
    device.drop();
    vi.advanceTimersByTime(9_000);
    expect(on()).toMatchObject({ id: line, isTitle: true, typing: true });

    vi.advanceTimersByTime(2_000);

    expect(on()).toBeNull();
    expect(wordsOf(line)).toBe("Rake");
    expect(device.waiting).toBe(waiting);
    expect(messages.shown.get()).toBeNull();
  });

  it("keeps what they type in it until it closes", () => {
    device.drop();
    vi.advanceTimersByTime(5_000);
    device.type(" it");
    vi.advanceTimersByTime(6_000);

    expect(on()).toBeNull();
    expect(wordsOf(line)).toBe("Rake it");
    expect(messages.shown.get()).toBeNull();
  });

  it("goes on when the connection is back before it closes", () => {
    device.drop();
    vi.advanceTimersByTime(5_000);
    device.connect();
    vi.advanceTimersByTime(20_000);

    expect(on()).toMatchObject({ id: line, isTitle: true, typing: true });
  });

  it("has its name back when they erased it as it closes", () => {
    device.drop();
    device.editor.type(line, "", 0);
    vi.advanceTimersByTime(11_000);

    expect(wordsOf(line)).toBe("Rake");
  });
});

it("a new line stays open to type in without a connection", () => {
  device.editor.add(paper);
  device.drop();
  device.type("Sweep");
  vi.advanceTimersByTime(20_000);

  expect(on()).toMatchObject({ text: "Sweep", typing: true });
});

it("an item's date can still be changed from its page without a connection", () => {
  const at = { paper: page, id: shed, parentId: device.home, isTitle: true };
  device.drop();
  device.editor.openFor(at, "date");
  vi.advanceTimersByTime(20_000);
  expect(on()?.panel).toBe("date");

  device.editor.setWhen({ starts: today, ends: "", timeZone: "" });

  expect(device.found(shed)?.when?.starts).toBe(today);
});
