import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Connection, losingWords, waitingWords } from "../../src/documents/frame/connection";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Connection", () => {
  it("counts the changes that wait until it reaches Foyer again", () => {
    let reaches = false;
    const connection = new Connection(() => reaches);
    connection.changed();
    connection.changed();
    expect(connection.waiting.get()).toBe(2);

    reaches = true;
    connection.look();

    expect(connection.online.get()).toBe(true);
    expect(connection.waiting.get()).toBe(0);
  });

  it("counts nothing while it reaches Foyer", () => {
    const connection = new Connection(() => true);
    connection.changed();
    expect(connection.waiting.get()).toBe(0);
  });

  it("shows it's trying before it says how that went", () => {
    let reaches = false;
    const connection = new Connection(() => reaches);
    connection.tryAgain();
    reaches = true;
    expect(connection.trying.get()).toBe(true);
    expect(connection.online.get()).toBe(false);

    vi.advanceTimersByTime(1000);

    expect(connection.trying.get()).toBe(false);
    expect(connection.online.get()).toBe(true);
  });
});

describe("what's said about changes that wait", () => {
  it.each([
    [0, "Nothing is waiting to be sent."],
    [1, "1 change is waiting on this phone."],
    [3, "3 changes are waiting on this phone."],
  ])("says how many wait: %i", (changes, words) => {
    expect(waitingWords(changes, "phone")).toBe(words);
  });

  it.each([
    [1, "1 change isn’t sent yet. Signing out loses it."],
    [2, "2 changes aren’t sent yet. Signing out loses them."],
  ])("says what signing out loses: %i", (changes, words) => {
    expect(losingWords(changes)).toBe(words);
  });
});
