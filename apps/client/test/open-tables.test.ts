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

  it("gives two versions side by side, with how much more the second is", () => {
    const opens = [
      opened(main, "first open", { "page shows": 1_000, "downloaded KB": 40 }),
      opened(change, "first open", { "page shows": 1_250, "downloaded KB": 30 }),
      opened(change, "re-open", { "page shows": 300, "downloaded KB": 0 }),
      opened(main, "re-open", { "page shows": 310, "downloaded KB": 0 }),
    ];
    const good4G = { network: "good 4G" };

    expect(tableOf(opens, [main, change])).toEqual([
      {
        ...good4G,
        open: "first open",
        number: "page shows",
        [main]: 1_000,
        [change]: 1_250,
        difference: 250,
      },
      {
        ...good4G,
        open: "first open",
        number: "downloaded KB",
        [main]: 40,
        [change]: 30,
        difference: -10,
      },
      {
        ...good4G,
        open: "re-open",
        number: "page shows",
        [main]: 310,
        [change]: 300,
        difference: -10,
      },
      {
        ...good4G,
        open: "re-open",
        number: "downloaded KB",
        [main]: 0,
        [change]: 0,
        difference: 0,
      },
    ]);
  });

  it("keeps the versions in the order asked for, whichever was opened first", () => {
    const opens = [
      opened(change, "first open", { "page shows": 1_250 }),
      opened(main, "first open", { "page shows": 1_000 }),
    ];

    const [row] = tableOf(opens, [main, change]);

    expect(Object.keys(row ?? {}).slice(-3)).toEqual([main, change, "difference"]);
    expect(row?.difference).toBe(250);
  });

  it("shows no difference for an open that only one version made", () => {
    const opens = [opened(change, "first open", { "page shows": 1_250 })];

    const [row] = tableOf(opens, [main, change]);

    expect(row).toMatchObject({ [change]: 1_250, [main]: Number.NaN, difference: Number.NaN });
  });
});
