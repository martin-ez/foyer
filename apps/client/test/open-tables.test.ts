import { describe, expect, it } from "vitest";
import type { Milestones, Open, Opened } from "../open-checks/measure";
import { tableOf } from "../open-checks/tables";

const change = "this checkout";
const main = "origin/main";

function opened(version: string, open: Open, milestones: Milestones): Opened {
  return { app: "the new app", version, network: "good 4G", open, milestones };
}

describe("tableOf", () => {
  it("gives the median of each number over the times each open was made", () => {
    const opens = [
      opened(change, "first open", { "page shows": 900, "downloaded KB": 40 }),
      opened(change, "re-open", { "page shows": 300, "downloaded KB": 0 }),
      opened(change, "first open", { "page shows": 2_000, "downloaded KB": 41 }),
      opened(change, "first open", { "page shows": 1_000, "downloaded KB": 40 }),
    ];

    expect(tableOf(opens, [change])).toEqual([
      {
        network: "good 4G",
        open: "first open",
        "page shows": 1_000,
        "downloaded KB": 40,
        times: 3,
      },
      { network: "good 4G", open: "re-open", "page shows": 300, "downloaded KB": 0, times: 1 },
    ]);
  });

  it("gives both versions' medians, and how much more the second's median and lowest are", () => {
    const opens = [
      opened(main, "first open", { "page shows": 1_000, "downloaded KB": 40 }),
      opened(change, "first open", { "page shows": 1_250, "downloaded KB": 30 }),
      opened(change, "first open", { "page shows": 1_900, "downloaded KB": 30 }),
      opened(main, "first open", { "page shows": 980, "downloaded KB": 40 }),
      opened(main, "first open", { "page shows": 1_700, "downloaded KB": 40 }),
      opened(change, "first open", { "page shows": 1_100, "downloaded KB": 30 }),
    ];

    expect(tableOf(opens, [main, change])).toEqual([
      {
        network: "good 4G",
        open: "first open",
        number: "page shows",
        [main]: 1_000,
        [change]: 1_250,
        difference: 250,
        "difference of lowest": 120,
      },
      {
        network: "good 4G",
        open: "first open",
        number: "downloaded KB",
        [main]: 40,
        [change]: 30,
        difference: -10,
        "difference of lowest": -10,
      },
    ]);
  });

  it("compares each open on each network on its own", () => {
    const opens = [
      opened(main, "first open", { "page shows": 1_000 }),
      opened(change, "first open", { "page shows": 1_250 }),
      opened(change, "re-open", { "page shows": 300 }),
      opened(main, "re-open", { "page shows": 310 }),
      { ...opened(main, "re-open", { "page shows": 500 }), network: "weak signal" },
      { ...opened(change, "re-open", { "page shows": 540 }), network: "weak signal" },
    ];

    const rows = tableOf(opens, [main, change]);

    expect(rows.map((row) => [row.network, row.open, row.difference])).toEqual([
      ["good 4G", "first open", 250],
      ["good 4G", "re-open", -10],
      ["weak signal", "re-open", 40],
    ]);
  });

  it("puts the versions' columns in the order asked for, whichever was opened first", () => {
    const opens = [
      opened(change, "first open", { "page shows": 1_250 }),
      opened(main, "first open", { "page shows": 1_000 }),
    ];

    const columns = Object.keys(tableOf(opens, [main, change])[0] ?? {});

    expect(columns.indexOf(main)).toBeLessThan(columns.indexOf(change));
  });

  it("gives no difference for an open that only one version made", () => {
    const opens = [opened(change, "first open", { "page shows": 1_250 })];

    const [row] = tableOf(opens, [main, change]);

    expect(row).toMatchObject({ [change]: 1_250, [main]: Number.NaN, difference: Number.NaN });
  });
});
