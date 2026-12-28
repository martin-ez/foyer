import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Key } from "../src/frame/key";
import { messages } from "../src/frame/messages";
import type { PageParts } from "../src/frame/parts";
import { Paper } from "../src/writing/paper";
import { pressedIn } from "../src/writing/pressed";
import { PretendDevice } from "./pretend-device";

let device: PretendDevice;
let paper: Paper;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  device.places.goTo([{ id: device.home, way: "place" }]);
  paper = new Paper(device.home, device.home);
  device.editor.shown(paper);
  device.editor.add(paper);
  device.type("Rake");
  device.editor.press("Enter", false);
  device.type("Oil the shears");
  vi.advanceTimersByTime(2_000);
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const rows = () => device.view.rowsIn(device.home).map((row) => (row.is === "line" ? row : null));
const names = () => rows().map((row) => row?.line.text);
const on = () => {
  const on = device.editor.on.get();
  if (!on) throw new Error("Nobody types");
  return on;
};

function press(key: string, held: Partial<Key> = {}, chosen = { from: 0, to: 0 }): boolean {
  const none = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false };
  const nowhere = { rows: new Map(), title: { isWritten: false } } as unknown as PageParts;
  return pressedIn(device.editor, nowhere, on(), { ...none, ...held, key }, chosen);
}

describe("a key pressed while someone types", () => {
  it("takes back the last thing they did with ⌘Z", () => {
    expect(press("z", { metaKey: true })).toBe(true);
    expect(on().text).toBe("");
  });

  it.each([
    ["b", "**Oil** the shears"],
    ["i", "*Oil* the shears"],
  ])("writes what they chose in another way with ⌘ and %s", (key, text) => {
    expect(press(key, { metaKey: true }, { from: 0, to: 3 })).toBe(true);
    expect(on().text).toBe(text);
  });

  it("gives a task a date with ⌘D", () => {
    device.editor.makeTask(true);
    expect(press("d", { metaKey: true })).toBe(true);
    expect(on().panel).toBe("date");
  });

  it("goes into a task's page with ⌘Return", () => {
    device.editor.makeTask(true);
    const { id } = on();
    expect(press("Enter", { metaKey: true })).toBe(true);
    expect(device.places.inUse.get()).toBe(id);
  });

  it("moves the row with ⌥ and an arrow", () => {
    expect(press("ArrowUp", { altKey: true })).toBe(true);
    device.editor.stop();
    expect(names()).toEqual(["Oil the shears", "Rake"]);
  });

  it("starts another line with Return, where the caret is", () => {
    expect(press("Enter", {}, { from: 4, to: 4 })).toBe(true);
    device.editor.stop();
    expect(names()).toEqual(["Rake", "Oil ", "the shears"]);
  });

  it("does nothing with keys that only type or move in the words", () => {
    for (const key of ["a", "ArrowLeft", "Home"]) expect(press(key)).toBe(false);
    expect(press("ArrowRight", { shiftKey: true })).toBe(false);
    expect(press("c", { metaKey: true })).toBe(false);
  });
});

describe("several lines pasted while someone types", () => {
  it.each([
    ["the end of a line", "Oil the shears", "", "Flour"],
    ["the middle of a line", "Oil", " the shears", "Flour the shears"],
  ])("put the caret after them, at %s", (_, before, after, last) => {
    const words = `${before} Eggs\nFlour`;
    device.editor.type(on().id, words + after, words.length);
    vi.advanceTimersByTime(2_000);

    const caret = { from: "Flour".length, to: "Flour".length };
    expect(names()).toEqual(["Rake", `${before} Eggs`, last]);
    expect(on()).toMatchObject({ text: last, ...caret });
    expect(device.editor.wanted.get()).toEqual({ id: on().id, ...caret });
  });
});
