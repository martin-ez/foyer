import { change, newId } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdMoving } from "../src/design/stillness";
import { Paper } from "../src/writing/paper";
import { PretendDevice } from "./pretend-device";

let device: PretendDevice;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  device.send();
});
afterEach(async () => {
  await device.close();
  vi.useRealTimers();
});

const arrived = () => device.household.arrived.get();

function sendLine(): string {
  const id = newId();
  const place = { parentId: device.home, spaceId: device.home, position: "a5" };
  device.send({ case: "line", value: { id, ...place, kind: LineKind.TEXT, text: "Buy seeds" } });
  return id;
}

describe("what arrives from elsewhere", () => {
  it("is counted as the pages show it", () => {
    const before = arrived();
    const countedWith: boolean[] = [];
    device.household.view.follow(() => countedWith.push(arrived() > before));
    const id = sendLine();

    expect(device.line(id)?.text).toBe("Buy seeds");
    expect(countedWith).toEqual([true]);
  });

  it("isn't what the person does here", () => {
    const paper = new Paper(device.home, device.home);
    device.editor.shown(paper);
    const before = arrived();
    device.editor.add(paper);
    device.type("Rake");
    device.editor.press("Enter", false);
    device.type("Oil");
    device.editor.stop();
    const itemId = newId();
    const place = { parentId: device.home, position: "a7" };
    device.make(change({ case: "itemCreate", value: { itemId, title: "Sweep", ...place } }));

    expect(device.found(itemId)?.title).toBe("Sweep");
    expect(arrived()).toBe(before);
  });

  it("waits to be counted while something moves", async () => {
    const before = arrived();
    const stopMoving = holdMoving();
    const id = sendLine();
    expect(arrived()).toBe(before);

    stopMoving();
    await Promise.resolve();
    expect(device.line(id)).toBeDefined();
    expect(arrived()).toBeGreaterThan(before);
  });

  it("is counted when it shows with something the person does meanwhile", () => {
    const before = arrived();
    const stopMoving = holdMoving();
    const id = sendLine();
    const place = { parentId: device.home, position: "a7" };
    device.make(change({ case: "itemCreate", value: { itemId: newId(), title: "Mow", ...place } }));

    expect(device.line(id)).toBeDefined();
    expect(arrived()).toBeGreaterThan(before);
    stopMoving();
  });
});
