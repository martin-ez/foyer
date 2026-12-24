import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paces } from "../../../src/documents/design/tokens";
import { MakingRoom } from "../../../src/documents/frame/making-room";
import { asElement, PretendView } from "./pretend-ipad";

vi.mock("react-native", async () => (await import("./pretend-ipad")).reactNative);

const rowTall = 40;

function listOf(...ids: string[]) {
  const rows = new Map(
    ids.map((id, index) => {
      const row = Object.assign(new PretendView(), {
        offsetTop: index * rowTall,
        style: {},
        animate: () => ({ cancel: () => {} }),
      });
      return [id, asElement(row)] as const;
    }),
  );
  const list = Object.assign(new PretendView(), { top: 100 });
  return { rows, list: asElement(list) };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("rows of the iPad that make room for the one that's held", () => {
  it("are where they were at first", () => {
    const { rows, list } = listOf("milk", "bread", "eggs");
    const room = new MakingRoom(rows, "milk");
    expect(Object.fromEntries(room.tops(list))).toEqual({ milk: 100, bread: 140, eggs: 180 });
  });

  it("glide to their new places, while the held one is under the finger at once", () => {
    const { rows, list } = listOf("milk", "bread", "eggs");
    const room = new MakingRoom(rows, "milk");
    room.put("milk", 35);
    room.put("bread", -rowTall);

    vi.advanceTimersByTime(paces.row.duration / 2);
    expect(room.tops(list).get("milk")).toBe(135);
    expect(room.tops(list).get("bread")).toBeLessThan(140);
    expect(room.tops(list).get("bread")).toBeGreaterThan(100);
    expect(room.tops(list).get("eggs")).toBe(180);

    vi.advanceTimersByTime(paces.row.duration / 2);
    expect(room.tops(list).get("bread")).toBe(100);
  });

  it("go on gliding when they're put again where they're going", () => {
    const { rows, list } = listOf("milk", "bread");
    const room = new MakingRoom(rows, "milk");
    room.put("bread", -rowTall);
    vi.advanceTimersByTime(paces.row.duration - 1);
    room.put("bread", -rowTall);
    vi.advanceTimersByTime(1);
    expect(room.tops(list).get("bread")).toBe(100);
  });

  it("are where they were going as soon as it's let go of", () => {
    const { rows, list } = listOf("milk", "bread");
    const room = new MakingRoom(rows, "milk");
    room.put("bread", -rowTall);
    vi.advanceTimersByTime(paces.row.duration / 2);
    room.stop();
    expect(room.tops(list).get("bread")).toBe(100);
  });
});
