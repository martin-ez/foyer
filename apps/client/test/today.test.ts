import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Today = typeof import("../src/shell/today");

let today: Today;
const stops: (() => void)[] = [];

function listen(heard: string[], name: string): () => void {
  const stop = today.onNewDay(() => heard.push(`${name} ${today.todayShown()}`));
  stops.push(stop);
  return stop;
}

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 8, 23, 58, 30) });
  vi.resetModules();
  today = await import("../src/shell/today");
});

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.useRealTimers();
});

describe("useToday's day", () => {
  it("stays on the day it shows past midnight while Foyer is on the screen", () => {
    const heard: string[] = [];
    listen(heard, "lists");

    vi.setSystemTime(new Date(2026, 11, 9, 7, 0));
    vi.advanceTimersByTime(10 * 60_000);
    today.foyerOpened();

    expect(heard).toEqual([]);
    expect(today.todayShown()).toBe("2026-12-08");
    expect(today.dayBefore()).toBeNull();
  });

  it("moves on once Foyer is opened again on a new day, telling every listener once", () => {
    const heard: string[] = [];
    listen(heard, "lists");
    listen(heard, "notebook");

    today.foyerLeft();
    vi.setSystemTime(new Date(2026, 11, 9, 7, 0));
    expect(heard).toEqual([]);
    today.foyerOpened();

    expect(heard).toEqual(["lists 2026-12-09", "notebook 2026-12-09"]);
    expect(today.todayShown()).toBe("2026-12-09");
    expect(today.dayBefore()).toBe("2026-12-08");

    today.foyerOpened();
    today.foyerLeft();
    today.foyerOpened();
    expect(heard).toHaveLength(2);
  });

  it("gives the day shown before as the last one, after days away", () => {
    listen([], "calendar");
    today.foyerLeft();
    vi.setSystemTime(new Date(2026, 11, 9, 7, 0));
    today.foyerOpened();
    today.foyerLeft();
    vi.setSystemTime(new Date(2026, 11, 12, 8, 0));
    today.foyerOpened();

    expect(today.todayShown()).toBe("2026-12-12");
    expect(today.dayBefore()).toBe("2026-12-09");
  });

  it("stops telling a listener once it stops listening", () => {
    const heard: string[] = [];
    const stopLists = listen(heard, "lists");
    listen(heard, "notebook");

    stopLists();
    today.foyerLeft();
    vi.setSystemTime(new Date(2026, 11, 9, 7, 0));
    today.foyerOpened();
    expect(heard).toEqual(["notebook 2026-12-09"]);
  });
});
