import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Paper } from "../src/writing/paper";
import { PretendDevice } from "./pretend-device";

let device: PretendDevice;
let paper: Paper;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  device.places.goTo([{ id: device.home, way: "place" }]);
  paper = new Paper(device.home, device.home);
  device.editor.shown(paper);
});
afterEach(async () => {
  await device.close();
  vi.useRealTimers();
});

const isTyping = () => device.editor.on.get()?.typing ?? false;

function addTask(title: string): string {
  device.editor.add(paper);
  device.editor.makeTask(true);
  device.type(title);
  const { id = "" } = device.editor.on.get() ?? {};
  device.editor.stop();
  return id;
}

describe("closing a panel", () => {
  it("goes back to typing in the item it was opened from", () => {
    const id = addTask("Rake the leaves");
    device.tap(paper, id);
    device.editor.openPanel("date");
    expect(device.editor.goesBackToTyping()).toBe(true);

    device.editor.closePanel();
    expect(isTyping()).toBe(true);
  });

  it("goes back to typing in a new line without words", () => {
    device.editor.add(paper);
    device.editor.openPanel("type");
    expect(device.editor.goesBackToTyping()).toBe(true);

    device.editor.closePanel();
    expect(isTyping()).toBe(true);
  });

  it("starts no typing when it was opened for an item nobody was typing in", () => {
    const id = addTask("Rake the leaves");
    expect(device.editor.goesBackToTyping()).toBe(false);
    device.editor.openFor({ paper, id, parentId: paper.id, isTitle: false }, "date");
    expect(device.editor.goesBackToTyping()).toBe(false);

    device.editor.closePanel();
    expect(device.editor.on.get()).toBeNull();
  });
});
