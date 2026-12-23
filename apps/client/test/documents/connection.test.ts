import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Connection, losingWords, waitingWords } from "../../src/documents/frame/connection";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Connection", () => {
  it("is online while it opens and once it's open, and says when it waits for the day's limits", () => {
    const connection = new Connection(() => {});
    const shown = (["opening", "open", "lost", "limited"] as const).map((state) => {
      connection.take(state, { count: 0, since: null });
      return [connection.online.get(), connection.limited.get()];
    });
    expect(shown).toEqual([
      [true, false],
      [true, false],
      [false, false],
      [false, true],
    ]);
  });

  it("tries once at a time, long enough to see", () => {
    const tryNow = vi.fn();
    const connection = new Connection(tryNow);
    connection.tryAgain();
    connection.tryAgain();
    expect(tryNow).toHaveBeenCalledTimes(1);
    expect(connection.trying.get()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(connection.trying.get()).toBe(false);
  });
});

describe("what's said about changes that wait", () => {
  const now = Date.UTC(2026, 11, 22, 12);
  const hours = 60 * 60 * 1000;

  it.each([
    [0, null, "Nothing is waiting to be sent."],
    [1, 2, "1 change is waiting on this phone."],
    [3, 2, "3 changes are waiting on this phone."],
    [3, 30, "3 changes are waiting on this phone since Monday."],
  ])("says how many wait, and since when after a day: %i for %s hours", (count, ago, words) => {
    const since = ago === null ? null : now - ago * hours;
    expect(waitingWords({ count, since }, "phone", now, () => "Monday")).toBe(words);
  });

  it.each([
    [1, "1 change isn’t sent yet. Signing out loses it."],
    [2, "2 changes aren’t sent yet. Signing out loses them."],
  ])("says what signing out loses: %i", (changes, words) => {
    expect(losingWords(changes)).toBe(words);
  });
});
