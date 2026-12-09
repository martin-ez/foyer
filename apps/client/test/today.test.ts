import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onNewDay, todayByClock } from "../src/shell/today";

const stops: (() => void)[] = [];

function listen(heard: string[], name: string): () => void {
  const stop = onNewDay(() => heard.push(`${name} ${todayByClock()}`));
  stops.push(stop);
  return stop;
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 8, 23, 58, 30) });
});

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.useRealTimers();
});

describe("onNewDay", () => {
  it("moves today on and tells every listener once, within a minute of midnight", () => {
    const heard: string[] = [];
    listen(heard, "lists");
    listen(heard, "notebook");
    heard.length = 0;
    expect(todayByClock()).toBe("2026-12-08");

    vi.advanceTimersByTime(60_000);
    expect(heard).toEqual([]);
    vi.advanceTimersByTime(60_000);
    expect(heard).toEqual(["lists 2026-12-09", "notebook 2026-12-09"]);
    expect(todayByClock()).toBe("2026-12-09");

    vi.advanceTimersByTime(10 * 60_000);
    expect(heard).toHaveLength(2);
  });

  it("stops telling a listener once it stops listening", () => {
    const heard: string[] = [];
    const stopLists = listen(heard, "lists");
    listen(heard, "notebook");
    heard.length = 0;

    stopLists();
    vi.advanceTimersByTime(2 * 60_000);
    expect(heard).toEqual(["notebook 2026-12-09"]);
  });

  it("catches up with a day that started while nothing listened, as the next listener starts", () => {
    const heard: string[] = [];
    listen(heard, "lists")();
    heard.length = 0;
    vi.setSystemTime(new Date(2026, 11, 10, 7, 0));
    vi.advanceTimersByTime(2 * 60_000);
    expect(heard).toEqual([]);
    expect(todayByClock()).toBe("2026-12-08");

    listen(heard, "calendar");
    expect(todayByClock()).toBe("2026-12-10");
    expect(heard).toEqual(["calendar 2026-12-10"]);
  });
});
