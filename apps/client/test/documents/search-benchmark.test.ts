import { benchmark, outcomesOf, reportOf } from "@foyer/search-benchmark";
import { type ChangeValue, change, newId, positionAtEnd } from "@foyer/shared/documents";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { clock } from "../../src/documents/household/clock";
import { searchIn } from "../../src/documents/household/searching";
import { PretendDevice, today } from "./pretend-device";

let device: PretendDevice;

beforeAll(async () => {
  device = await new PretendDevice("/new").open();
  device.make(...changesFor(device.inbox));
});
afterAll(() => device.close());

function changesFor(inboxId: string): ChangeValue[] {
  const last = new Map<string, string>();
  const placeIn = (parentId: string) => {
    const before = last.get(parentId);
    const position = positionAtEnd(before ? [before] : []);
    last.set(parentId, position);
    return { parentId, position };
  };
  const names = new Set(benchmark.items.map(({ space }) => space));
  names.delete("Inbox");
  const spaces = [...names].map((name) => {
    const space = { spaceId: name, name, colour: "teal" };
    return change({ case: "spaceCreate", value: space });
  });
  const items = benchmark.items.flatMap(
    ({ id, title, task = false, done, lines = [], ...item }) => {
      const parentId = item.in ?? (item.space === "Inbox" ? inboxId : item.space);
      const made = { ...placeIn(parentId), itemId: id, title, task };
      const ticked = { tickId: newId(), itemId: id, occurrence: "", today };
      return [
        change({ case: "itemCreate", value: made }),
        ...lines.map((line) => {
          const [kind, text] = line.startsWith("# ")
            ? [LineKind.HEADING, line.slice(2)]
            : [LineKind.TEXT, line];
          const value = { ...placeIn(id), lineId: newId(), kind, text };
          return change({ case: "lineCreate", value });
        }),
        ...(done ? [change({ case: "itemTick", value: ticked })] : []),
      ];
    },
  );
  return [...spaces, ...items];
}

const search = (typed: string) => searchIn(device.view, clock.get(), typed).map(({ id }) => id);

describe("the word search on the made-up household", () => {
  it("holds everything in it", () => {
    const missing = benchmark.items.filter(({ id }) => !device.view.wayTo(id));

    expect(missing).toEqual([]);
  });

  it.each(["choosing", "reporting"] as const)("finds as much as before, %s", async (half) => {
    const report = reportOf(outcomesOf(benchmark, half, search));

    await expect(report).toMatchFileSnapshot(`./search-benchmark/word-search-${half}.md`);
  });
});
