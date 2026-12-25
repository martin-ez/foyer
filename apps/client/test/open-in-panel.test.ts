import { change, newId } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Paper } from "../src/writing/paper";
import { PretendDevice } from "./pretend-device";

let device: PretendDevice;
let paper: Paper;

beforeEach(async () => {
  device = await new PretendDevice("/").open();
  paper = new Paper(device.home, device.home);
  device.editor.shown(paper);
});
afterEach(() => device.close());

function task(title: string): string {
  const itemId = newId();
  const { home: spaceId } = device;
  device.make(
    change({
      case: "itemCreate",
      value: { itemId, parentId: spaceId, position: "a1", title, task: true },
    }),
  );
  return itemId;
}

describe("what's open in a panel", () => {
  it("stays while the panel is open, and starts over with the next one", () => {
    const { editor } = device;
    device.tap(paper, task("Order seeds"));
    editor.openPanel("date");
    expect(editor.openInPanel.get()).toEqual({});
    editor.openInPanel.set({ field: "repeat" });
    editor.setWhen({ starts: "2026-12-24", ends: "", timeZone: "" });
    expect(editor.openInPanel.get()).toEqual({ field: "repeat" });

    editor.closePanel();
    editor.openPanel("date");
    expect(editor.openInPanel.get()).toEqual({});
  });

  it("starts over in the panel of something else", () => {
    const { editor } = device;
    const [seeds, pots] = [task("Order seeds"), task("Bring the pots inside")];
    const at = (id: string) => ({ paper, id, parentId: paper.id, isTitle: false });
    editor.openFor(at(seeds), "date");
    editor.openInPanel.set({ field: "repeat" });
    editor.openFor(at(pots), "date");

    expect(editor.on.get()).toMatchObject({ id: pots, panel: "date" });
    expect(editor.openInPanel.get()).toEqual({});
  });
});
