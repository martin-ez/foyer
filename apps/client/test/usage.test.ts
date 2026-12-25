import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import { GetUsageResponseSchema } from "@foyer/shared/gen/foyer/documents/v1/usage_pb";
import { describe, expect, it, vi } from "vitest";
import {
  allLimits,
  storageUsed,
  storageWords,
  syncingToday,
  syncingWords,
  type Usage,
  whenWords,
} from "../src/settings/usage";
import { usageFrom } from "../src/settings/usage-answer";
import { readAgainAfter, UsageReading } from "../src/settings/usage-reading";

const morning = Date.UTC(2026, 11, 22, 8, 38);
const tomorrow = Date.UTC(2026, 11, 23, 0, 1);
const clockAt = (at: number) => {
  const time = new Date(at);
  return `${time.getHours()}:${String(time.getMinutes()).padStart(2, "0")}`;
};
const liftAt = Date.UTC(2026, 11, 23);
const midnight = clockAt(liftAt);

function usage(changed: Usage["limits"] = {}): Usage {
  return {
    readAt: morning,
    liftAt,
    limits: {
      requests: { used: 31_200, limit: 100_000 },
      liveUpdates: { used: 6_900, limit: 33_333 },
      saves: { used: 9_400, limit: 100_000 },
      reads: { used: 640_000, limit: 5_000_000 },
      connections: { used: 640, limit: 5_000 },
      picturesRead: { used: 12, limit: 200 },
      searchByMeaning: { used: 1_240, limit: 10_000 },
      storage: { used: 620_000_000, limit: 5_000_000_000 },
      pictures: { used: 90_000_000, limit: 1_500_000_000 },
      ...changed,
    },
  };
}

describe("today's syncing", () => {
  it.each([
    ["the part of connected apps, which stops only them", "connections"],
    ["the pictures whose words were read, which only search waits for", "picturesRead"],
    ["search by meaning, which goes on finding words", "searchByMeaning"],
  ])("never goes by %s", (_, limit) => {
    const spent = usage({ [limit]: { used: 200, limit: 200 } });
    expect(syncingToday(spent, false, morning)).toMatchObject({ says: "31%", close: false });
    expect(syncingWords(spent, false, morning)).toBeNull();
  });

  it("shows whichever daily limit is closest, and never the storage", () => {
    const full = { storage: { used: 5_000_000_000, limit: 5_000_000_000 } };
    expect(syncingToday(usage(full), false, morning)).toMatchObject({ says: "31%", close: false });
    const saves = { saves: { used: 45_000, limit: 100_000 } };
    expect(syncingToday(usage(saves), false, morning).says).toBe("45%");
  });

  it.each([
    [79_999, false],
    [80_000, true],
  ])("needs a look from 80%% of a limit, with %i requests", (used, close) => {
    const near = usage({ requests: { used, limit: 100_000 } });
    expect(syncingToday(near, false, morning).close).toBe(close);
    expect(syncingWords(near, false, morning) !== null).toBe(close);
  });

  it("says what happens if the limit is reached, and until when", () => {
    const near = usage({ requests: { used: 92_400, limit: 100_000 } });
    expect(syncingWords(near, false, morning)).toBe(
      `Close to today’s limit. If it’s reached, changes wait on each device until ${midnight}.`,
    );
  });

  it("never says a limit is all used before it is", () => {
    const almost = usage({ requests: { used: 99_990, limit: 100_000 } });
    expect(syncingToday(almost, false, morning).says).toBe("99%");
    expect(syncingWords(almost, false, morning)).toContain("Close to");
  });

  it.each([
    ["the numbers say so", usage({ requests: { used: 100_004, limit: 100_000 } }), false],
    ["the household says so before the numbers do", usage(), true],
    ["the numbers can't be read any more", null, true],
  ])("says that changes wait once the limit is reached, when %s", (_, known, stopped) => {
    expect(syncingToday(known, stopped, morning)).toMatchObject({ says: "100%", share: 1 });
    expect(syncingWords(known, stopped, morning)).toBe(
      `Today’s limit is reached. Changes wait on each device until ${midnight}.`,
    );
  });

  it("doesn't say changes wait for real-time updates, which they never do", () => {
    const used = (count: number) => usage({ liveUpdates: { used: count, limit: 33_333 } });
    for (const count of [30_000, 33_333]) {
      expect(syncingWords(used(count), false, morning)).not.toContain("hanges wait");
      expect(syncingWords(used(count), false, morning)).toContain(midnight);
    }
  });

  it("isn't known while a limit that can't be read could be closer", () => {
    const only = (used: number): Usage => ({
      ...usage(),
      limits: { liveUpdates: { used, limit: 33_333 } },
    });
    expect(syncingToday(only(330), false, morning)).toMatchObject({
      says: "Not known here",
      share: null,
    });
    expect(syncingToday(only(30_000), false, morning)).toMatchObject({ says: "90%", close: true });
  });

  it("knows nothing of a day that began after the numbers were read", () => {
    const yesterdays = usage({ requests: { used: 95_000, limit: 100_000 } });
    expect(syncingToday(yesterdays, false, tomorrow).share).toBeNull();
    expect(syncingWords(yesterdays, false, tomorrow)).toBeNull();
  });
});

describe("the storage", () => {
  const stored = (used: number) => usage({ storage: { used, limit: 5_000_000_000 } });

  it("says nothing until it's nearly full", () => {
    expect(storageUsed(usage())).toMatchObject({ says: "12%", close: false });
    expect(storageWords(usage())).toBeNull();
  });

  it("says that nothing new can be saved once it's full", () => {
    expect(storageUsed(stored(4_100_000_000)).close).toBe(true);
    expect(storageWords(stored(4_100_000_000))).toBe(
      "The storage is nearly full. Once it is, nothing new can be saved.",
    );
    expect(storageWords(stored(5_000_000_000))).toBe(
      "The storage is full. Nothing new can be saved.",
    );
  });

  const pictures = (used: number) => ({ pictures: { used, limit: 1_500_000_000 } });

  it("shows the pictures instead when they're closer to their own limit, and says so", () => {
    expect(storageUsed(usage(pictures(600_000_000)))).toMatchObject({ says: "40%", close: false });
    expect(storageWords(usage(pictures(600_000_000)))).toBeNull();
    expect(storageUsed(usage(pictures(1_260_000_000)))).toMatchObject({ says: "84%", close: true });
    expect(storageWords(usage(pictures(1_260_000_000)))).toBe(
      "The storage for pictures is nearly full. Once it is, pictures can’t be added. Deleted ones give their room back after 30 days. Everything else works.",
    );
  });

  it("is about everything stored when that's closer than the pictures", () => {
    const both = usage({
      ...pictures(1_260_000_000),
      storage: { used: 4_600_000_000, limit: 5_000_000_000 },
    });
    expect(storageUsed(both).says).toBe("92%");
    expect(storageWords(both)).toContain("The storage is nearly full");
  });

  it("is full once the largest picture wouldn't fit, since the household refuses it", () => {
    const largest = 1_650_000;
    const room = usage(pictures(1_500_000_000 - largest));
    expect(storageUsed(room).says).toBe("99%");

    const none = usage(pictures(1_500_000_000 - largest + 1));
    expect(storageUsed(none)).toMatchObject({ says: "100%", share: 1 });
    expect(storageWords(none)).toBe(
      "The storage for pictures is full. Pictures can’t be added. Deleted ones give their room back after 30 days. Everything else works.",
    );
  });

  it("isn't known while everything stored can't be read, unless the pictures are close", () => {
    const only = (used: number): Usage => ({ ...usage(), limits: pictures(used) });
    expect(storageUsed(only(600_000_000))).toMatchObject({ says: "Not known here", share: null });
    expect(storageWords(only(600_000_000))).toBeNull();
    expect(storageUsed(only(1_260_000_000))).toMatchObject({ says: "84%", close: true });
  });
});

describe("all limits", () => {
  it("says how much of each is used", () => {
    expect(allLimits(usage()).map(({ name, says }) => `${name}: ${says}`)).toEqual([
      "Requests: 31,200 of 100,000",
      "Real-time updates: 6,900 of 33,333",
      "Saves: 9,400 of 100,000",
      "Reads: 640,000 of 5,000,000",
      "Connected apps: 640 of 5,000",
      "Words in pictures: 12 of 200 pictures",
      "Search: 1,240 of 10,000 in the last 24 hours",
      "Storage: 620 MB of 5 GB",
      "Pictures: 90 MB of 1.5 GB",
    ]);
  });

  it("leaves the bar of one that can't be read empty, and says so", () => {
    const { requests: _, ...limits } = usage().limits;
    const [requests, liveUpdates] = allLimits({ ...usage(), limits });
    expect(requests).toMatchObject({ share: null, says: "Not known here" });
    expect(liveUpdates?.share).toBeCloseTo(0.207);
  });

  it.each([
    [7_999, null],
    [8_000, "Close to its limit. If it’s reached, Search finds only words until room comes back."],
    [10_000, "Its limit is reached. Search finds only words until room comes back."],
    [13_036, "Its limit is reached. Search finds only words until room comes back."],
  ])("says what happens at the end of search by meaning, with %i used", (used, note) => {
    const listed = allLimits(usage({ searchByMeaning: { used, limit: 10_000 } }));
    const search = listed.find(({ name }) => name === "Search");
    expect(search).toMatchObject({ note, close: note !== null });
    expect(listed.filter((each) => each !== search && each.note !== null)).toEqual([]);
  });

  it("says when they were read and when the daily ones start again", () => {
    expect(whenWords(usage())).toBe(
      `Read at ${clockAt(morning)}, a few minutes behind. All but search, storage and pictures start again at ${midnight}.`,
    );
  });
});

describe("the backend's answer", () => {
  const times = { readAt: timestampFromMs(morning), limitsLiftAt: timestampFromMs(liftAt) };

  it("gives every number, and when they were read", () => {
    const answer = create(GetUsageResponseSchema, {
      ...times,
      requests: { used: 31_200n, limit: 100_000n },
      saves: { used: 9_400n, limit: 100_000n },
      reads: { used: 640_000n, limit: 5_000_000n },
      connections: { used: 640n, limit: 5_000n },
      picturesRead: { used: 12n, limit: 200n },
      searchByMeaning: { used: 1_240n, limit: 10_000n },
      storage: { used: 620_000_000n, limit: 5_000_000_000n },
      pictures: { used: 90_000_000n, limit: 1_500_000_000n },
      liveUpdates: { used: 6_900n, limit: 33_333n },
    });
    expect(usageFrom(answer)).toEqual(usage());
  });

  it("leaves out the numbers the backend couldn't read, rather than calling them none", () => {
    const liveUpdates = { used: 0n, limit: 33_333n };
    const { limits } = usageFrom(create(GetUsageResponseSchema, { ...times, liveUpdates }));
    expect(limits).toEqual({ liveUpdates: { used: 0, limit: 33_333 } });
  });

  it("is no answer without its times", () => {
    expect(() => usageFrom(create(GetUsageResponseSchema, {}))).toThrow();
  });
});

describe("UsageReading", () => {
  it("reads the numbers again only after a while", async () => {
    let now = morning;
    const ask = vi.fn(async () => ({ ...usage(), readAt: now }));
    const reading = new UsageReading(ask, () => now);
    await Promise.all([reading.read(), reading.read()]);
    now += readAgainAfter - 1;
    await reading.read();
    expect(ask).toHaveBeenCalledOnce();

    now += 1;
    await reading.read();

    expect(ask).toHaveBeenCalledTimes(2);
    expect(reading.known.get().usage?.readAt).toBe(now);
  });

  it("goes by the device's own clock, even when it's far from the backend's", async () => {
    let now = morning + 24 * 60 * 60_000;
    const ask = vi.fn(async () => usage());
    const reading = new UsageReading(ask, () => now);
    await reading.read();
    now += readAgainAfter - 1;
    await reading.read();
    expect(ask).toHaveBeenCalledOnce();
  });

  it("keeps the last numbers when they can't be read again, and tries the next time", async () => {
    let now = morning;
    const ask = vi.fn(async () => usage());
    const reading = new UsageReading(ask, () => now);
    await reading.read();
    now += readAgainAfter;
    ask.mockRejectedValueOnce(new Error("Offline"));

    await reading.read();
    expect(reading.known.get()).toEqual({ usage: usage(), failed: true });

    await reading.read();
    expect(reading.known.get().failed).toBe(false);
  });
});
