import { change, newId } from "@foyer/shared/documents";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../src/documents/frame/messages";
import { Paper } from "../../src/documents/writing/paper";
import { PretendDevice } from "./pretend-device";

const pause = 2_000;

let device: PretendDevice;
let paper: Paper;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/new").open();
  device.places.goTo([{ id: device.home, way: "place" }]);
  paper = new Paper(device.home, device.home);
  device.editor.shown(paper);
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const canTakeBack = () => device.editor.canTakeBack.get();
const typing = () => {
  const on = device.editor.on.get();
  return on?.typing ? on.text : null;
};
const names = () =>
  device.view
    .rowsIn(device.home)
    .map((row) => (row.is === "item" ? `task ${row.item.title}` : row.line.text));

function write(...lines: string[]) {
  device.editor.add(paper);
  for (const [at, line] of lines.entries()) {
    if (at > 0) device.editor.press("Enter", false);
    device.type(line);
    vi.advanceTimersByTime(pause);
  }
}

describe("taking back what was done", () => {
  it("can be done from the first thing typed until it's all taken back, and typing goes on", () => {
    device.editor.add(paper);
    expect(canTakeBack()).toBe(false);
    write("Rake the leaves", "Oil the shears");
    expect(canTakeBack()).toBe(true);

    device.editor.takeBack();
    expect(canTakeBack()).toBe(true);
    expect(typing()).toBe("");
    device.editor.takeBack();

    expect(canTakeBack()).toBe(false);
    expect(typing()).toBe("");
    device.editor.stop();
    expect(names()).toEqual([]);
  });

  it("has nothing to do for a letter that was typed and erased at once", () => {
    write("Rake");
    device.editor.takeBack();
    device.type("x");
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "", 0);

    expect(canTakeBack()).toBe(false);
  });

  it("can't be done again once a message's Undo did it", () => {
    const itemId = newId();
    const place = { parentId: device.home, position: "a5" };
    device.make(change({ case: "itemCreate", value: { itemId, title: "Rake", ...place } }));
    device.tap(paper, itemId);
    const on = device.editor.on.get();
    if (on) device.editor.deleteOn(on);
    expect(canTakeBack()).toBe(true);
    messages.take();

    expect(names()).toEqual(["task Rake"]);
    expect(canTakeBack()).toBe(false);
  });

  it("goes on in an empty line, in the same place, when the row someone was on goes", () => {
    write("Rake", "Oil", "Sweep");
    const [, oil] = device.view.rowsIn(device.home);
    device.tap(paper, oil?.id ?? "");
    device.editor.type(oil?.id ?? "", "", 0);
    device.editor.makeTask(true);
    device.editor.takeBack();

    expect(typing()).toBe("");
    device.type("Mow");
    device.editor.stop();
    expect(names()).toEqual(["Rake", "Mow", "Sweep"]);
  });

  it("leaves nothing behind when nothing is typed in that empty line", () => {
    write("Rake", "Oil");
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "", 0);
    device.editor.makeTask(true);
    device.editor.takeBack();
    device.editor.stop();

    expect(names()).toEqual(["Rake"]);
  });
});
