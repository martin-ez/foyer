import { create, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { newId } from "@foyer/shared";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { HouseholdMessageSchema, RowSchema } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { neverSent } from "../../src/switch/never-sent";
import {
  type ConnectionEvents,
  HouseholdSync,
  type KeptChange,
  type UnsentChanges,
} from "../../src/sync/household-sync";

const me = "019a8f4e-5c00-7000-8000-000000000001";
const home = "019a8f4e-5c00-7000-8000-0000000000a2";

class KeptChanges implements UnsentChanges {
  kept: KeptChange[] = [];
  load = async () => [...this.kept];
  keep = (changes: KeptChange[]) => {
    this.kept.push(...changes);
  };
  forget = (changeIds: string[]) => {
    this.kept = this.kept.filter(({ changeId }) => !changeIds.includes(changeId));
  };
}

let unsent: KeptChanges;
let sync: HouseholdSync;

/** Today's app, open on a household that says it's frozen before the member changes anything. */
async function openFrozen() {
  let events: ConnectionEvents | undefined;
  sync = new HouseholdSync({
    memberId: me,
    unsent,
    connect: (given) => {
      events = given;
      return { send: () => {}, close: () => {} };
    },
  });
  sync.start();
  await vi.advanceTimersByTimeAsync(0);
  const say = (message: MessageInitShape<typeof HouseholdMessageSchema>["message"]) =>
    events?.received(toBinary(HouseholdMessageSchema, create(HouseholdMessageSchema, { message })));
  const value = { id: home, kind: SpaceKind.SHARED, name: "Home" };
  const row = create(RowSchema, { seq: 1n, row: { case: "space", value } });
  say({ case: "welcome", value: { seq: 1n, memberId: me } });
  say({ case: "frozen", value: { why: "Foyer is moving." } });
  say({ case: "pullReply", value: { rows: [row], cursor: 1n, done: true } });
}

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date("2026-12-22T18:04:00Z") });
  unsent = new KeptChanges();
  await openFrozen();
});

afterEach(() => {
  sync.stop();
  vi.useRealTimers();
});

describe("what a device never sent from today's app", () => {
  it("is listed in the order it was done, in words, with when", async () => {
    sync.addTask(home, "Milk");
    vi.advanceTimersByTime(60_000);
    sync.renameSpace(home, "Our home");

    const listed = await neverSent(unsent).load();

    expect(listed.map(({ words, at }) => [words, new Date(at).toISOString()])).toEqual([
      ["Adding “Milk”", "2026-12-22T18:04:00.000Z"],
      ["Renaming a space to “Our home”", "2026-12-22T18:05:00.000Z"],
    ]);
  });

  it("is one thing for what the member did at once, however many changes it took", async () => {
    sync.addTask(home, "Water the plants", { date: "2026-12-24", time: 9 * 60 });

    expect(unsent.kept.length).toBeGreaterThan(1);
    expect(await neverSent(unsent).load()).toMatchObject([
      { words: "Adding “Water the plants”", times: 1 },
    ]);
  });

  it("is one thing for the same done again and again, with how many times", async () => {
    for (const _ of [1, 2, 3]) {
      sync.addTask(home, "Milk");
      vi.advanceTimersByTime(60_000);
    }

    const listed = await neverSent(unsent).load();

    expect(listed).toMatchObject([{ words: "Adding “Milk”", times: 3 }]);
    expect(new Date(listed[0]?.at ?? 0).toISOString()).toBe("2026-12-22T18:06:00.000Z");
  });

  it("is forgotten with all its changes, and kept again as it was", async () => {
    sync.addTask(home, "Water the plants", { date: "2026-12-24", time: 9 * 60 });
    sync.addTask(home, "Milk");
    const before = [...unsent.kept];
    const kept = neverSent(unsent);
    const [plants] = await kept.load();
    const id = plants?.id ?? newId();

    kept.forget(id);
    const left = await neverSent(unsent).load();
    kept.keepAgain(id);

    expect(left.map(({ words }) => words)).toEqual(["Adding “Milk”"]);
    expect(unsent.kept).toHaveLength(before.length);
    expect(new Set(unsent.kept)).toEqual(new Set(before));
  });
});
